import { analyzeImageFromUrl } from "./analyzer.js";

// 产线云端图库增量去重审核引擎
// 说明：
// - 支持两种数据源模式：'mock'（本地模拟产线摄像头云端流，开箱即可验证去重与判定逻辑）
//   和 'api'（预留真实后端库增量拉取接口：{ items: [{ imageId, url, capturedAt, status }] }）
// - 以 imageId 建立已审核集合 auditedIds，已审图片永久跳过，绝不重复审核。

const STORAGE_KEY = "gaishi_qc_settings_v1";

function loadSettings(defaultCapId) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        standardCapId: parsed.standardCapId || defaultCapId,
        presetTime: parsed.presetTime || "08:00",
        autoDailyEnabled: parsed.autoDailyEnabled !== false,
        dataSource: parsed.dataSource || "mock",
        apiEndpoint: parsed.apiEndpoint || "",
        pollIntervalSec: Number(parsed.pollIntervalSec) || 6,
        lastPresetDate: parsed.lastPresetDate || "",
      };
    }
  } catch {
    // 忽略存储异常
  }
  return {
    standardCapId: defaultCapId,
    presetTime: "08:00",
    autoDailyEnabled: true,
    dataSource: "mock",
    apiEndpoint: "",
    pollIntervalSec: 6,
    lastPresetDate: "",
  };
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 忽略存储异常
  }
}

function formatTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export class AuditEngine {
  constructor(capsDb, onUpdate) {
    this.capsDb = capsDb;
    this.onUpdate = onUpdate;
    const defaultCap = capsDb.find((c) => c.id === "cola_std") || capsDb[0];
    this.settings = loadSettings(defaultCap?.id || "");
    this.auditedIds = new Set(); // 已审核图片 ID 去重表
    this.records = [];           // 最新在前的时间轴流水
    this.stats = {
      ingested: 0,
      audited: 0,
      pass: 0,
      fail: 0,
      review: 0,
      skipped: 0,
    };
    this.cursor = 0;
    this.streamRunning = true;
    this.timerId = null;
    this.lastBatchIds = []; // 保留最近一批 ID，用于一键“验证重复推图”
    this.isBusy = false;
  }

  getStandardCap() {
    return this.capsDb.find((c) => c.id === this.settings.standardCapId) || this.capsDb[0];
  }

  setStandardCap(capId) {
    if (!this.capsDb.some((c) => c.id === capId)) return;
    this.settings.standardCapId = capId;
    this.settings.lastPresetDate = todayStr();
    saveSettings(this.settings);
    this.onUpdate?.({ type: "standard", standardCap: this.getStandardCap() });
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.restartTimer();
    this.onUpdate?.({ type: "settings", settings: this.settings });
  }

  // 检查每日早间预设时间标记
  checkDailyPresetBanner() {
    const now = new Date();
    const [hh, mm] = (this.settings.presetTime || "08:00").split(":").map((v) => Number(v) || 0);
    const targetMins = hh * 60 + mm;
    const curMins = now.getHours() * 60 + now.getMinutes();
    if (!this.settings.autoDailyEnabled) return "手动锁定模式";
    return curMins >= targetMins ? `每日 ${this.settings.presetTime} 已生效` : `将于 ${this.settings.presetTime} 切换`;
  }

  // 模拟生成一个摄像头抓拍批次（75% 今日标准盖正常品、15% 混盖异常、10% 同色近亲待复核）
  buildMockBatch(count = 2) {
    const std = this.getStandardCap();
    const others = this.capsDb.filter((c) => c.id !== std.id);
    const batch = [];
    for (let i = 0; i < count; i++) {
      this.cursor += 1;
      const imageId = `CAM-${todayStr().replace(/-/g, "")}-${String(this.cursor).padStart(4, "0")}`;
      const r = Math.random();
      let srcCap = std;
      if (r > 0.72 && others.length) {
        srcCap = others[Math.floor(Math.random() * others.length)];
      }
      batch.push({
        imageId,
        url: srcCap.faceUrl,
        sourceCapId: srcCap.id,
        capturedAt: formatTime(),
        alreadyAuditedRemote: false,
      });
    }
    this.lastBatchIds = batch.map((b) => ({ ...b }));
    return batch;
  }

  // 对单条待处理图片执行真实去重 + 视觉特征比对判定
  async processItem(item) {
    this.stats.ingested += 1;
    // 核心去重规则：已审核过的图片 ID 或远端已标记已审，直接跳过，不再重复调用特征审核！
    if (item.alreadyAuditedRemote || this.auditedIds.has(item.imageId)) {
      this.stats.skipped += 1;
      const dupRecord = {
        id: `DUP-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        imageId: item.imageId,
        url: item.url,
        capturedAt: formatTime(),
        status: "skipped",
        statusLabel: "已审跳过",
        matchCap: this.getStandardCap(),
        score: null,
        stdScore: null,
        note: "命中云端已审去重表，未重复消耗审核算力",
      };
      this.records.unshift(dupRecord);
      if (this.records.length > 60) this.records.pop();
      return dupRecord;
    }

    const std = this.getStandardCap();
    const analysis = await analyzeImageFromUrl(item.url, this.capsDb);
    const top1 = analysis.top[0];
    const stdEntry = analysis.all.find((e) => e.cap.id === std.id) || top1;

    // 真实比对判定：是否匹配「今日标准盖」
    let status = "pass";
    let statusLabel = "合格";
    let note = `与今日标准盖「${std.label}」高度一致`;
    if (top1.cap.id !== std.id || stdEntry.score.total < 0.62) {
      status = "fail";
      statusLabel = "异常拦截";
      note = `疑似混盖/错盖（最接近 ${top1.cap.label} ${(top1.score.total * 100).toFixed(1)}%，非今日标准盖）`;
      this.stats.fail += 1;
    } else if (stdEntry.score.total < 0.78) {
      status = "review";
      statusLabel = "待复核";
      note = `主色一致但特征相似度偏低，建议人工复核`;
      this.stats.review += 1;
    } else {
      this.stats.pass += 1;
    }

    this.stats.audited += 1;
    this.auditedIds.add(item.imageId);

    const record = {
      id: item.imageId,
      imageId: item.imageId,
      url: item.url,
      capturedAt: item.capturedAt || formatTime(),
      status,
      statusLabel,
      matchCap: top1.cap,
      standardCap: std,
      score: top1.score,
      stdScore: stdEntry.score,
      queryHex: analysis.queryHex,
      top3: analysis.top,
      note,
    };
    this.records.unshift(record);
    if (this.records.length > 60) this.records.pop();
    return record;
  }

  async pullOnce(customBatch = null) {
    if (this.isBusy) return [];
    this.isBusy = true;
    try {
      let batch = customBatch;
      if (!batch) {
        if (this.settings.dataSource === "api" && this.settings.apiEndpoint.trim()) {
          const resp = await fetch(this.settings.apiEndpoint.trim(), {
            method: "GET",
            headers: { Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`接口返回 HTTP ${resp.status}`);
          const payload = await resp.json();
          batch = Array.isArray(payload.items) ? payload.items : [];
        } else {
          batch = this.buildMockBatch(1);
        }
      }

      const processed = [];
      for (const item of batch) {
        processed.push(await this.processItem(item));
      }
      this.onUpdate?.({
        type: "batch",
        records: this.records,
        stats: { ...this.stats },
        cursor: this.cursor,
        newItems: processed,
        latestVerdict: this.getLatestVerdict(),
      });
      return processed;
    } catch (err) {
      this.onUpdate?.({ type: "error", message: err.message || "拉取云端图库失败" });
      return [];
    } finally {
      this.isBusy = false;
    }
  }

  // 一键重推上一批已审图片，实测验证“已审过图片绝不重复审”
  async testDuplicatePush() {
    if (!this.lastBatchIds.length) {
      await this.pullOnce(this.buildMockBatch(2));
    }
    const dupBatch = this.lastBatchIds.slice(0, 2).map((b) => ({ ...b, capturedAt: formatTime() }));
    return this.pullOnce(dupBatch);
  }

  getLatestVerdict() {
    const latest = this.records.find((r) => r.status !== "skipped");
    if (!latest) return "pass";
    if (latest.status === "fail") return "fail";
    if (latest.status === "review") return "review";
    return "pass";
  }

  // 一键模拟一次真实特征比对（pass=拿今日标准盖测, fail=拿异种盖测），零伪造分数
  async simulateVerdict(kind = "fail") {
    const std = this.getStandardCap();
    const others = this.capsDb.filter((c) => c.id !== std.id);
    const srcCap = kind === "pass" || !others.length ? std : others[Math.floor(Math.random() * others.length)];
    this.cursor += 1;
    const imageId = `CAM-${todayStr().replace(/-/g, "")}-${String(this.cursor).padStart(4, "0")}`;
    const item = {
      imageId,
      url: srcCap.faceUrl,
      sourceCapId: srcCap.id,
      capturedAt: formatTime(),
      alreadyAuditedRemote: false,
    };
    this.lastBatchIds = [{ ...item }];
    return this.pullOnce([item]);
  }

  // 初始化预填少量真实模拟样本，确保首屏打开为健康绿态，后续流或手动按钮可随时触发红灯告警
  async seedInitial() {
    const initBatch = this.buildMockBatch(9);
    for (const item of initBatch) {
      await this.processItem(item);
    }
    // 末尾补 1 条今日标准盖样本作为最新基准，保证开局为平静绿光地球
    const std = this.getStandardCap();
    this.cursor += 1;
    const passItem = {
      imageId: `CAM-${todayStr().replace(/-/g, "")}-${String(this.cursor).padStart(4, "0")}`,
      url: std.faceUrl,
      sourceCapId: std.id,
      capturedAt: formatTime(),
      alreadyAuditedRemote: false,
    };
    await this.processItem(passItem);
    this.lastBatchIds = [{ ...passItem }];

    // 演示 1 条去重跳过记录
    await this.processItem({ ...passItem, capturedAt: formatTime() });
    this.onUpdate?.({
      type: "seed",
      records: this.records,
      stats: { ...this.stats },
      cursor: this.cursor,
      latestVerdict: this.getLatestVerdict(),
    });
    this.restartTimer();
  }

  setStreamRunning(running) {
    this.streamRunning = Boolean(running);
    this.restartTimer();
    this.onUpdate?.({ type: "stream", running: this.streamRunning });
  }

  restartTimer() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.streamRunning) {
      const ms = Math.max(2500, (this.settings.pollIntervalSec || 6) * 1000);
      this.timerId = setInterval(() => {
        if (this.streamRunning && !this.isBusy) {
          this.pullOnce();
        }
      }, ms);
    }
  }

  dispose() {
    if (this.timerId) clearInterval(this.timerId);
  }
}
