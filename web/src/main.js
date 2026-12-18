import { CapOrbitScene } from "./scene.js";
import { AuditEngine } from "./auditEngine.js";
import { analyzeImageFile } from "./analyzer.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let capsDb = [];
let scene = null;
let engine = null;
let selectedCapId = "";
let selectedRecordId = "";
let compareFilter = "all";
let compareSelectedId = "";
let toastTimer = null;

const el = {
  stage: $("#stage"),
  hoverReticle: $("#hover-reticle"),
  hrSeq: $("#hr-seq"),
  hrName: $("#hr-name"),
  voidPill: $("#void-pill"),
  voidPillDot: $("#void-pill-dot"),
  voidPillText: $("#void-pill-text"),
  heroHeader: $("#hero-header"),
  heroSubtitle: $("#hero-subtitle"),
  heroGlassBar: $("#hero-glass-bar"),
  heroDot: $("#hero-dot"),
  heroStdLabel: $("#hero-std-label"),
  heroRateLabel: $("#hero-rate-label"),
  heroCountLabel: $("#hero-count-label"),
  loader: $("#loader"),
  ldBar: $("#ld-bar"),
  ldText: $("#ld-text"),
  focusBar: $("#focus-bar"),
  btnBackOrbit: $("#btn-back-orbit"),

  connDot: $("#conn-dot"),
  hudSummary: $("#hud-summary"),
  btnStatus: $("#btn-status"),
  btnManual: $("#btn-manual"),
  fileInput: $("#file-input"),
  btnCompare: $("#btn-compare"),
  btnAudit: $("#btn-audit"),
  btnSettings: $("#btn-settings"),
  btnGallery: $("#btn-gallery"),
  hudBottom: $(".hud-bottom"),
  hudHint: $("#hud-hint"),

  popoverSettings: $("#popover-settings"),
  presetStatus: $("#preset-status"),
  presetTime: $("#preset-time"),
  stdCard: $("#std-card"),
  stdThumb: $("#std-thumb"),
  stdName: $("#std-name"),
  stdSpec: $("#std-spec"),
  btnSpin: $("#btn-spin"),
  btnReset: $("#btn-reset"),
  btnApiCfg: $("#btn-api-cfg"),

  drawerInspector: $("#drawer-inspector"),
  btnCloseInspector: $("#btn-close-inspector"),
  inspectorTitle: $("#inspector-title"),
  cmpQuery: $("#cmp-query"),
  cmpQueryLabel: $("#cmp-query-label"),
  cmpRef: $("#cmp-ref"),
  cmpRefLabel: $("#cmp-ref-label"),
  statusBadge: $("#status-badge"),
  inspCapId: $("#insp-cap-id"),
  scoreBig: $("#score-big"),
  scoreBars: $("#score-bars"),
  inspNote: $("#insp-note"),
  propName: $("#prop-name"),
  propStd: $("#prop-std"),
  propDia: $("#prop-dia"),
  propH: $("#prop-h"),
  propCraft: $("#prop-craft"),
  swStd: $("#sw-std"),
  swQ: $("#sw-q"),
  btnSetStd: $("#btn-set-std"),
  btnFocusCap: $("#btn-focus-cap"),
  btnDlGlb: $("#btn-dl-glb"),

  drawerAudit: $("#drawer-audit"),
  btnCloseAudit: $("#btn-close-audit"),
  auSource: $("#au-source"),
  kpiAudited: $("#kpi-audited"),
  kpiRate: $("#kpi-rate"),
  kpiFail: $("#kpi-fail"),
  kpiReview: $("#kpi-review"),
  kpiSkip: $("#kpi-skip"),
  tlCursor: $("#tl-cursor"),
  tlTrack: $("#tl-track"),
  btnStreamToggle: $("#btn-stream-toggle"),
  btnPullNow: $("#btn-pull-now"),
  btnDupTest: $("#btn-dup-test"),
  btnApiCfg2: $("#btn-api-cfg-2"),

  galleryModal: $("#gallery-modal"),
  galleryGrid: $("#gallery-grid"),
  btnCloseGallery: $("#btn-close-gallery"),
  compareModal: $("#compare-modal"),
  btnCloseCompare: $("#btn-close-compare"),
  cmpVerdictPill: $("#cmp-verdict-pill"),
  cmpSourceNote: $("#cmp-source-note"),
  cmpKAudited: $("#cmp-k-audited"),
  cmpKPass: $("#cmp-k-pass"),
  cmpKFail: $("#cmp-k-fail"),
  cmpKSkip: $("#cmp-k-skip"),
  btnCmpSimPass: $("#btn-cmp-sim-pass"),
  btnCmpSimFail: $("#btn-cmp-sim-fail"),
  btnCmpPull: $("#btn-cmp-pull"),
  btnCmpUpload: $("#btn-cmp-upload"),
  btnCmpDup: $("#btn-cmp-dup"),
  cmpHero: $("#cmp-hero"),
  clQueryImg: $("#cl-query-img"),
  clQueryCap: $("#cl-query-cap"),
  clVerdictBadge: $("#cl-verdict-badge"),
  clScoreNum: $("#cl-score-num"),
  clRecId: $("#cl-rec-id"),
  clBars: $("#cl-bars"),
  clNote: $("#cl-note"),
  clStdImg: $("#cl-std-img"),
  clStdCap: $("#cl-std-cap"),
  cmpGrid: $("#cmp-grid"),
  apiModal: $("#api-modal"),
  btnCloseApi: $("#btn-close-api"),
  apiMode: $("#api-mode"),
  apiEndpoint: $("#api-endpoint"),
  apiInterval: $("#api-interval"),
  btnSaveApi: $("#btn-save-api"),
  toast: $("#toast"),
};

function showToast(msg, ms = 2400) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, ms);
}

function toggleAuditDrawer(open) {
  const show = typeof open === "boolean" ? open : el.drawerAudit.hidden;
  el.drawerAudit.hidden = !show;
  el.btnAudit.classList.toggle("active", show);
  el.hudBottom.classList.toggle("is-hidden", show || !el.focusBar.hidden);
  if (show) el.popoverSettings.hidden = true;
}

function toggleSettingsPopover(open) {
  const show = typeof open === "boolean" ? open : el.popoverSettings.hidden;
  el.popoverSettings.hidden = !show;
  el.btnSettings.classList.toggle("active", show);
  if (show) {
    el.drawerInspector.hidden = true;
  }
}

function renderStandardPanel() {
  const std = engine.getStandardCap();
  if (!std) return;
  el.stdThumb.src = std.thumbUrl;
  el.stdName.textContent = `${std.seq} ${std.label}`;
  el.stdSpec.textContent = `${std.spec.standard} · Ø${std.spec.outerDiaMm.toFixed(1)}mm`;
  el.presetTime.value = engine.settings.presetTime;
  el.presetStatus.textContent = engine.checkDailyPresetBanner();
  scene?.setStandardCap(std.id);

  const isApi = engine.settings.dataSource === "api" && engine.settings.apiEndpoint.trim();
  el.auSource.textContent = isApi ? "后端云端库" : "模拟云端流";
  renderSummary(engine.stats);
}

function renderSummary(stats) {
  const isApi = engine.settings.dataSource === "api" && engine.settings.apiEndpoint.trim();
  const srcLabel = isApi ? "云端库" : "模拟流";
  const verdict = engine.getLatestVerdict();
  const rate = stats.audited > 0 ? `${((stats.pass / stats.audited) * 100).toFixed(1)}%` : "—";

  if (!engine.streamRunning) {
    el.connDot.className = "dot-live paused";
  } else {
    el.connDot.className = `dot-live ${verdict === "fail" ? "fail" : verdict === "review" ? "review" : ""}`;
  }
  el.hudSummary.classList.toggle("is-fail", verdict === "fail");
  el.hudSummary.textContent =
    verdict === "fail"
      ? `${srcLabel} · 异常告警 · 点击中心空洞处理`
      : `${srcLabel} · 已审 ${stats.audited} · ${rate}`;
  if (el.heroSubtitle) {
    el.heroSubtitle.textContent =
      verdict === "fail"
        ? `检测到异常样本 · 已审 ${stats.audited} 件 · 请点击中心空洞核查`
        : `多维度视觉比对 · 18 款瓶盖实时监测`;
    el.heroSubtitle.classList.toggle("is-fail", verdict === "fail");
  }
  if (el.heroGlassBar) {
    const std = engine.getStandardCap();
    el.heroDot.className = !engine.streamRunning
      ? "dot-live paused"
      : `dot-live ${verdict === "fail" ? "fail" : verdict === "review" ? "review" : ""}`;
    el.heroGlassBar.classList.toggle("is-fail", verdict === "fail");
    if (std) el.heroStdLabel.textContent = `标准盖：${std.label}`;
    el.heroRateLabel.textContent = `合格率 ${rate}`;
    el.heroCountLabel.textContent = `已审 ${stats.audited}`;
  }

  scene?.setAlertState(verdict);

  if (el.cmpVerdictPill) {
    el.cmpVerdictPill.className = `verdict-pill ${verdict}`;
    el.cmpVerdictPill.textContent =
      verdict === "fail" ? "发现异常失败" : verdict === "review" ? "建议人工复核" : "当前正常";
    el.cmpSourceNote.textContent = isApi ? "真实后端云端库" : "本地模拟云端流";
    el.cmpKAudited.textContent = stats.audited.toLocaleString("zh-CN");
    el.cmpKPass.textContent = stats.pass.toLocaleString("zh-CN");
    el.cmpKFail.textContent = stats.fail.toLocaleString("zh-CN");
    el.cmpKSkip.textContent = stats.skipped.toLocaleString("zh-CN");
  }
}

function renderCompareHero(record) {
  const std = engine.getStandardCap();
  const rec = record || engine.records.find((r) => r.status !== "skipped") || engine.records[0];
  if (!rec) return;
  compareSelectedId = rec.id;

  const st = rec.status;
  el.cmpHero.className = `cmp-hero is-${st === "skipped" ? "pass" : st}`;
  el.clQueryImg.src = rec.url;
  el.clQueryCap.textContent = rec.matchCap ? `待检画面（最像 ${rec.matchCap.label}）` : "待检画面";
  el.clStdImg.src = (rec.standardCap || std).faceUrl;
  el.clStdCap.textContent = `今日标准盖：${(rec.standardCap || std).label}`;

  el.clVerdictBadge.className = `verdict-big ${st}`;
  el.clVerdictBadge.textContent =
    st === "pass" ? "对比成功" : st === "fail" ? "对比失败" : st === "review" ? "待复核" : "已去重跳过";
  el.clRecId.textContent = `${rec.imageId} · ${rec.capturedAt}`;
  el.clNote.textContent = rec.note;

  if (st === "skipped" || !rec.score) {
    el.clScoreNum.textContent = "已跳过";
    el.clBars.innerHTML = "";
  } else {
    el.clScoreNum.textContent = `${((rec.score.total || 0) * 100).toFixed(1)}%`;
    const items = [
      ["色彩", rec.score.colorSim],
      ["构图", rec.score.spatialSim],
      ["结构", rec.score.hashSim],
      ["纹理", rec.score.edgeSim],
    ];
    el.clBars.innerHTML = items
      .map(([name, val]) => {
        const pct = Math.round(val * 100);
        return `<div class="sb-item">
          <div class="sb-head"><span>${name}</span><span class="num">${pct}%</span></div>
          <div class="sb-track"><div class="sb-fill" style="width:${pct}%"></div></div>
        </div>`;
      })
      .join("");
  }
}

function renderCompareLibrary() {
  const list = engine.records.filter((r) => {
    if (compareFilter === "all") return true;
    return r.status === compareFilter;
  });
  const active = engine.records.find((r) => r.id === compareSelectedId) || list[0] || engine.records[0];
  if (active) renderCompareHero(active);

  el.cmpGrid.innerHTML = "";
  list.forEach((rec) => {
    const card = document.createElement("button");
    card.className = `cl-card ${rec.status}${rec.id === compareSelectedId ? " selected" : ""}`;
    const label =
      rec.status === "pass" ? "成功" : rec.status === "fail" ? "失败" : rec.status === "review" ? "待复核" : "已去重";
    const pct = rec.status === "skipped" || !rec.score ? "跳过" : `${((rec.score.total || 0) * 100).toFixed(1)}%`;
    card.innerHTML = `
      <div class="cl-card-top"></div>
      <img src="${rec.url}" alt="${rec.imageId}" loading="lazy" />
      <div class="cl-card-info">
        <div class="cl-card-line"><span>${label}</span><span class="num">${pct}</span></div>
        <div class="cl-card-sub num">${rec.capturedAt} · ${rec.imageId}</div>
      </div>
    `;
    card.addEventListener("click", () => {
      renderCompareHero(rec);
      $$(".cl-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
    });
    el.cmpGrid.appendChild(card);
  });
}

function openCompareModal(record = null) {
  el.popoverSettings.hidden = true;
  toggleAuditDrawer(false);
  el.drawerInspector.hidden = true;
  if (record) compareSelectedId = record.id;
  else {
    const newest = engine.records.find((r) => r.status !== "skipped") || engine.records[0];
    if (newest) compareSelectedId = newest.id;
  }
  renderSummary(engine.stats);
  renderCompareLibrary();
  el.compareModal.hidden = false;
}

function renderKpis(stats) {
  el.kpiAudited.textContent = stats.audited.toLocaleString("zh-CN");
  el.kpiRate.textContent = stats.audited > 0 ? `${((stats.pass / stats.audited) * 100).toFixed(1)}%` : "—";
  el.kpiFail.textContent = stats.fail.toLocaleString("zh-CN");
  el.kpiReview.textContent = stats.review.toLocaleString("zh-CN");
  el.kpiSkip.textContent = stats.skipped.toLocaleString("zh-CN");
  el.tlCursor.textContent = `游标 #${String(engine.cursor).padStart(4, "0")}`;
  renderSummary(stats);
}

function renderScoreBars(score) {
  if (!score) {
    el.scoreBars.innerHTML = "";
    return;
  }
  const items = [
    ["色彩", score.colorSim],
    ["构图", score.spatialSim],
    ["结构", score.hashSim],
    ["纹理", score.edgeSim],
  ];
  el.scoreBars.innerHTML = items
    .map(([name, val]) => {
      const pct = Math.round(val * 100);
      return `<div class="sb-item">
        <div class="sb-head"><span>${name}</span><span class="num">${pct}%</span></div>
        <div class="sb-track"><div class="sb-fill" style="width:${pct}%"></div></div>
      </div>`;
    })
    .join("");
}

function renderSpecProps(cap, queryHex = null) {
  el.propName.textContent = `${cap.seq} ${cap.label}`;
  el.propStd.textContent = cap.spec.standard;
  el.propDia.textContent = `${cap.spec.outerDiaMm.toFixed(1)} mm`;
  el.propH.textContent = `${cap.spec.heightMm.toFixed(1)} mm`;
  el.propCraft.textContent = cap.spec.craft;
  el.swStd.style.background = cap.baseHex;
  el.swQ.style.background = queryHex || `rgb(${cap.swatchRgb.join(",")})`;
  el.btnDlGlb.href = cap.modelUrl;
  el.btnDlGlb.download = `${cap.seq}_${cap.id}_${cap.label}.glb`;
}

function showCapInInspector(cap) {
  if (!cap) return;
  selectedCapId = cap.id;
  selectedRecordId = "";
  const std = engine.getStandardCap();

  el.inspectorTitle.textContent = "模型档案";
  el.cmpQuery.src = cap.thumbUrl;
  el.cmpQueryLabel.textContent = "3D 预览";
  el.cmpRef.src = std.faceUrl;
  el.cmpRefLabel.textContent = cap.id === std.id ? "当前标准" : "今日标准";

  el.statusBadge.className = "status-badge info";
  el.statusBadge.textContent = cap.id === std.id ? "今日标准" : cap.spec.categoryName;
  el.inspCapId.textContent = `#${cap.seq}`;
  el.scoreBig.textContent = cap.spec.categoryName;
  el.scoreBig.style.fontSize = "17px";
  el.scoreBars.innerHTML = "";
  el.inspNote.textContent = cap.note;

  renderSpecProps(cap);
  el.btnSetStd.textContent = cap.id === std.id ? "已是今日标准盖" : "设为今日标准盖";
  el.btnSetStd.disabled = cap.id === std.id;
  el.popoverSettings.hidden = true;
  el.drawerInspector.hidden = false;
  highlightSelectedClip();
}

function showRecordInInspector(record) {
  if (!record) return;
  selectedRecordId = record.id;
  const std = record.standardCap || engine.getStandardCap();
  const match = record.matchCap || std;
  selectedCapId = match.id;

  el.inspectorTitle.textContent = "审核详情";
  el.cmpQuery.src = record.url;
  el.cmpQueryLabel.textContent = "采集画面";
  el.cmpRef.src = std.faceUrl;
  el.cmpRefLabel.textContent = "标准参考";

  el.statusBadge.className = `status-badge ${record.status}`;
  el.statusBadge.textContent = record.statusLabel;
  el.inspCapId.textContent = record.imageId;

  if (record.status === "skipped") {
    el.scoreBig.textContent = "已跳过";
    el.scoreBig.style.fontSize = "22px";
    el.scoreBars.innerHTML = "";
  } else {
    el.scoreBig.style.fontSize = "28px";
    el.scoreBig.textContent = `${((record.score?.total || 0) * 100).toFixed(1)}%`;
    renderScoreBars(record.score);
  }
  el.inspNote.textContent = record.note;

  renderSpecProps(match, record.queryHex);
  el.btnSetStd.textContent = match.id === engine.getStandardCap().id ? "已是今日标准盖" : "将匹配盖设为标准";
  el.btnSetStd.disabled = match.id === engine.getStandardCap().id;
  el.popoverSettings.hidden = true;
  el.drawerInspector.hidden = false;
  highlightSelectedClip();
}

function highlightSelectedClip() {
  $$(".tl-clip").forEach((c) => c.classList.toggle("selected", c.dataset.rid === selectedRecordId));
}

function renderTimeline(records) {
  el.tlTrack.innerHTML = "";
  records.forEach((rec) => {
    const btn = document.createElement("button");
    btn.className = "tl-clip" + (rec.id === selectedRecordId ? " selected" : "");
    btn.dataset.rid = rec.id;
    const pctText = rec.status === "skipped" ? "已去重" : `${((rec.score?.total || 0) * 100).toFixed(1)}%`;
    btn.innerHTML = `
      <span class="tl-strip ${rec.status}"></span>
      <img src="${rec.url}" alt="${rec.imageId}" loading="lazy" />
      <div class="tl-cap-meta num">
        <span>${rec.capturedAt}</span>
        <span class="pct-${rec.status}">${pctText}</span>
      </div>
    `;
    btn.title = `${rec.imageId} · ${rec.statusLabel} · ${rec.note}`;
    btn.addEventListener("click", () => showRecordInInspector(rec));
    el.tlTrack.appendChild(btn);
  });
}

function buildGallery() {
  el.galleryGrid.innerHTML = "";
  capsDb.forEach((cap, idx) => {
    const card = document.createElement("button");
    card.className = "g-card";
    card.innerHTML = `
      <img src="${cap.thumbUrl}" alt="${cap.label}" loading="lazy" />
      <div class="g-info">
        <div class="g-name">${cap.seq}  ${cap.label}</div>
        <div class="g-sub num">${cap.spec.categoryName} · Ø${cap.spec.outerDiaMm}mm</div>
      </div>
    `;
    card.addEventListener("click", () => {
      el.galleryModal.hidden = true;
      toggleAuditDrawer(false);
      showCapInInspector(cap);
      scene?.focusCap(idx);
      el.focusBar.hidden = false;
      el.hudBottom.classList.add("is-hidden");
      el.heroHeader?.classList.add("is-hidden");
    });
    el.galleryGrid.appendChild(card);
  });
}

function openApiModal() {
  el.apiMode.value = engine.settings.dataSource;
  el.apiEndpoint.value = engine.settings.apiEndpoint;
  el.apiInterval.value = engine.settings.pollIntervalSec;
  el.apiModal.hidden = false;
}

async function handleManualFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("请选择 PNG / JPG / WebP 等图片文件");
    return;
  }
  showToast("正在本地比对补测图片…");
  try {
    const analysis = await analyzeImageFile(file, capsDb);
    const std = engine.getStandardCap();
    const top1 = analysis.top[0];
    const stdEntry = analysis.all.find((e) => e.cap.id === std.id) || top1;
    let status = "pass";
    let statusLabel = "合格";
    if (top1.cap.id !== std.id || stdEntry.score.total < 0.62) {
      status = "fail";
      statusLabel = "异常拦截";
    } else if (stdEntry.score.total < 0.78) {
      status = "review";
      statusLabel = "待复核";
    }
    const rec = {
      id: `MANUAL-${Date.now()}`,
      imageId: "手动补测",
      url: analysis.queryUrl,
      capturedAt: new Date().toTimeString().slice(0, 8),
      status,
      statusLabel,
      matchCap: top1.cap,
      standardCap: std,
      score: top1.score,
      stdScore: stdEntry.score,
      queryHex: analysis.queryHex,
      note: `最接近「${top1.cap.label}」（${(top1.score.total * 100).toFixed(1)}%）`,
    };
    engine.records.unshift(rec);
    engine.stats.ingested += 1;
    engine.stats.audited += 1;
    if (status === "pass") engine.stats.pass += 1;
    else if (status === "fail") engine.stats.fail += 1;
    else engine.stats.review += 1;
    renderTimeline(engine.records);
    renderKpis(engine.stats);
    if (!el.compareModal.hidden) {
      compareSelectedId = rec.id;
      renderCompareLibrary();
    } else {
      openCompareModal(rec);
    }
  } catch (err) {
    showToast(err.message || "图片分析失败");
  }
}

function exitFocus() {
  scene?.returnToOrbit();
  el.focusBar.hidden = true;
  el.hudBottom.classList.toggle("is-hidden", !el.drawerAudit.hidden);
  el.heroHeader?.classList.remove("is-hidden");
}

function bindEvents() {
  // 底部极简分类切换
  $$(".hud-tab[data-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".hud-tab[data-cat]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      el.focusBar.hidden = true;
      scene?.setFilter(btn.dataset.cat);
    });
  });

  // 底部极简环绕形态切换（单环 / 双环 / 球阵）
  $$(".hud-tab[data-layout]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".hud-tab[data-layout]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (!el.focusBar.hidden) exitFocus();
      scene?.setLayout(btn.dataset.layout);
    });
  });

  // 中心光学空洞下方胶囊 & 顶部毛玻璃指标条直达对比库
  el.voidPill?.addEventListener("click", () => openCompareModal());
  el.voidPill?.addEventListener("mouseenter", () => scene?.centerVoid?.setHovered(true));
  el.voidPill?.addEventListener("mouseleave", () => scene?.centerVoid?.setHovered(false));
  el.heroGlassBar?.addEventListener("click", () => openCompareModal());

  // 顶部极简导航
  el.btnStatus.addEventListener("click", () => {
    if (engine.getLatestVerdict() === "fail") openCompareModal();
    else toggleAuditDrawer();
  });
  el.btnCompare.addEventListener("click", () => openCompareModal());
  el.btnAudit.addEventListener("click", () => toggleAuditDrawer());
  el.btnCloseAudit.addEventListener("click", () => toggleAuditDrawer(false));

  // 对比库弹窗交互
  el.btnCloseCompare.addEventListener("click", () => { el.compareModal.hidden = true; });
  el.compareModal.querySelector(".modal-backdrop").addEventListener("click", () => { el.compareModal.hidden = true; });
  $$(".cmp-filters .glass-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".cmp-filters .glass-chip").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      compareFilter = btn.dataset.cf;
      renderCompareLibrary();
    });
  });
  el.btnCmpSimPass.addEventListener("click", async () => {
    const res = await engine.simulateVerdict("pass");
    if (res.length) {
      compareSelectedId = res[0].id;
      renderCompareLibrary();
      showToast("已模拟合格对比 → 中心空洞与标准盖恢复正常状态");
    }
  });
  el.btnCmpSimFail.addEventListener("click", async () => {
    const res = await engine.simulateVerdict("fail");
    if (res.length) {
      compareSelectedId = res[0].id;
      renderCompareLibrary();
      showToast("已模拟失败对比 → 中心空洞与今日标准盖已变红告警");
    }
  });
  el.btnCmpPull.addEventListener("click", async () => {
    const res = await engine.pullOnce();
    if (res.length) {
      compareSelectedId = res[0].id;
      renderCompareLibrary();
      showToast(`已拉取并对比 ${res.length} 张新图`);
    }
  });
  el.btnCmpUpload.addEventListener("click", () => el.fileInput.click());
  el.btnCmpDup.addEventListener("click", async () => {
    const res = await engine.testDuplicatePush();
    if (res.length) {
      compareSelectedId = res[0].id;
      renderCompareLibrary();
      showToast(`重复推送 ${res.length} 张已审图 → 已去重跳过`);
    }
  });

  el.btnSettings.addEventListener("click", () => toggleSettingsPopover());
  el.btnCloseInspector.addEventListener("click", () => {
    el.drawerInspector.hidden = true;
  });

  el.btnManual.addEventListener("click", () => el.fileInput.click());
  el.fileInput.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) handleManualFile(f);
    el.fileInput.value = "";
  });

  // 旋转与复位控制
  el.btnSpin.addEventListener("click", () => {
    const on = scene?.toggleMotion();
    el.btnSpin.textContent = on ? "开启中" : "已暂停";
    el.btnSpin.setAttribute("aria-pressed", String(Boolean(on)));
    el.btnSpin.classList.toggle("active", Boolean(on));
  });

  el.btnReset.addEventListener("click", () => {
    scene?.resetView();
    showToast("已复位环绕视角");
  });

  // 早间切换时间
  el.presetTime.addEventListener("change", () => {
    engine.updateSettings({ presetTime: el.presetTime.value || "08:00" });
    renderStandardPanel();
    showToast(`已设置每日早间 ${engine.settings.presetTime} 切换预设`);
  });

  // 标准盖卡片聚焦
  el.stdCard.addEventListener("click", () => {
    const std = engine.getStandardCap();
    const idx = capsDb.findIndex((c) => c.id === std.id);
    toggleSettingsPopover(false);
    showCapInInspector(std);
    if (idx >= 0) {
      scene?.focusCap(idx);
      el.focusBar.hidden = false;
      el.hudBottom.classList.add("is-hidden");
      el.heroHeader?.classList.add("is-hidden");
    }
  });

  el.btnSetStd.addEventListener("click", () => {
    if (!selectedCapId) return;
    engine.setStandardCap(selectedCapId);
    const std = engine.getStandardCap();
    renderStandardPanel();
    showCapInInspector(std);
    showToast(`已锁定今日标准盖：${std.label}`);
  });

  el.btnFocusCap.addEventListener("click", () => {
    const idx = capsDb.findIndex((c) => c.id === selectedCapId);
    if (idx >= 0) {
      toggleAuditDrawer(false);
      scene?.focusCap(idx);
      el.focusBar.hidden = false;
      el.hudBottom.classList.add("is-hidden");
      el.heroHeader?.classList.add("is-hidden");
    }
  });

  el.btnBackOrbit.addEventListener("click", exitFocus);

  // 审核流控制
  el.btnStreamToggle.addEventListener("click", () => {
    const next = !engine.streamRunning;
    engine.setStreamRunning(next);
    el.btnStreamToggle.textContent = next ? "暂停推流" : "恢复推流";
    el.btnStreamToggle.classList.toggle("active", next);
    el.connDot.classList.toggle("paused", !next);
    showToast(next ? "已恢复自动增量审核" : "已暂停自动拉取");
  });

  el.btnPullNow.addEventListener("click", async () => {
    const res = await engine.pullOnce();
    if (res.length) showToast(`已拉取并审核 ${res.length} 张新图`);
  });

  el.btnDupTest.addEventListener("click", async () => {
    const res = await engine.testDuplicatePush();
    if (res.length) showToast(`重复推送 ${res.length} 张已审图 → 已去重跳过`);
  });

  // 图鉴弹窗
  el.btnGallery.addEventListener("click", () => {
    el.popoverSettings.hidden = true;
    el.galleryModal.hidden = false;
  });
  el.btnCloseGallery.addEventListener("click", () => { el.galleryModal.hidden = true; });
  el.galleryModal.querySelector(".modal-backdrop").addEventListener("click", () => { el.galleryModal.hidden = true; });

  // 云端接口配置
  el.btnApiCfg.addEventListener("click", () => {
    el.popoverSettings.hidden = true;
    openApiModal();
  });
  el.btnApiCfg2.addEventListener("click", openApiModal);
  el.btnCloseApi.addEventListener("click", () => { el.apiModal.hidden = true; });
  el.apiModal.querySelector(".modal-backdrop").addEventListener("click", () => { el.apiModal.hidden = true; });
  el.btnSaveApi.addEventListener("click", () => {
    engine.updateSettings({
      dataSource: el.apiMode.value,
      apiEndpoint: el.apiEndpoint.value.trim(),
      pollIntervalSec: Math.max(3, Number(el.apiInterval.value) || 6),
    });
    renderStandardPanel();
    el.apiModal.hidden = true;
    showToast("已保存云端图库连接配置");
  });

  // 键盘快捷键
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!el.galleryModal.hidden) el.galleryModal.hidden = true;
      else if (!el.apiModal.hidden) el.apiModal.hidden = true;
      else if (!el.compareModal.hidden) el.compareModal.hidden = true;
      else if (!el.popoverSettings.hidden) toggleSettingsPopover(false);
      else if (!el.drawerInspector.hidden) el.drawerInspector.hidden = true;
      else if (!el.drawerAudit.hidden) toggleAuditDrawer(false);
      else if (!el.focusBar.hidden) exitFocus();
    } else if (e.key.toLowerCase() === "r" && e.target === document.body) {
      scene?.resetView();
    }
  });
}

async function init() {
  try {
    const res = await fetch("./data/caps_db.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    capsDb = await res.json();

    buildGallery();

    engine = new AuditEngine(capsDb, (evt) => {
      if (evt.type === "seed" || evt.type === "batch") {
        renderTimeline(evt.records);
        renderKpis(evt.stats);
        if (!el.compareModal.hidden) renderCompareLibrary();
      } else if (evt.type === "error") {
        showToast(`云端拉取提示：${evt.message}`);
      }
    });

    bindEvents();
    renderStandardPanel();

    scene = new CapOrbitScene(el.stage, capsDb, {
      onProgress(done, total) {
        el.ldBar.style.width = `${Math.round((done / total) * 100)}%`;
        el.ldText.textContent = `加载模型 ${done} / ${total}`;
      },
      onReady() {
        el.loader.classList.add("done");
        scene.setStandardCap(engine.getStandardCap().id);
        engine.seedInitial();
      },
      onInteract() {
        el.hudHint.classList.add("dim");
      },
      onVoidFrame(visible, sx, sy, bottomY, hovered, state) {
        if (!el.voidPill) return;
        const isFail = state === "fail";
        const isReview = state === "review";
        // 保持中心极致小巧纯粹：仅在鼠标悬停空洞或触发异常告警时轻盈浮现毛玻璃微提示
        const shouldShow = visible && (hovered || isFail || isReview);
        if (!shouldShow) {
          el.voidPill.hidden = true;
          return;
        }
        el.voidPill.classList.toggle("is-hovered", Boolean(hovered));
        el.voidPill.classList.toggle("is-fail", isFail);
        el.voidPill.classList.toggle("is-review", isReview);
        el.voidPillDot.className = `dot-live ${isFail ? "fail" : isReview ? "review" : ""}`;
        el.voidPillText.textContent = isFail
          ? "异常告警 · 点击核查"
          : isReview
          ? "待复核 · 进入对比库"
          : "进入对比库";
        el.voidPill.style.left = `${sx}px`;
        el.voidPill.style.top = `${Math.round(bottomY + 14)}px`;
        el.voidPill.hidden = false;
      },
      onOpenCompare() {
        openCompareModal();
      },
      onHover(cap, sx, sy) {
        if (!cap) {
          el.hoverReticle.hidden = true;
          return;
        }
        el.hrSeq.textContent = cap.seq;
        el.hrName.textContent = cap.label;
        el.hoverReticle.style.left = `${sx}px`;
        el.hoverReticle.style.top = `${sy}px`;
        el.hoverReticle.hidden = false;
      },
      onSelect(idx) {
        const cap = capsDb[idx];
        if (!cap) return;
        toggleAuditDrawer(false);
        showCapInInspector(cap);
        scene?.focusCap(idx);
        el.focusBar.hidden = false;
        el.hudBottom.classList.add("is-hidden");
      },
    });
  } catch (err) {
    console.error("初始化失败:", err);
    el.ldText.textContent = "资产数据库加载失败，请确认本地预览服务已启动";
  }
}

init();
