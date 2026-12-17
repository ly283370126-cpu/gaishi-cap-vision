// 浏览器端真实图像特征提取与比对引擎
// 与 scripts/build_web_assets.py 保持完全一致的特征定义，零随机/伪造分数。

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片读取失败，请更换格式重试"));
    img.src = src;
  });
}

function rgbToHex(rgb) {
  return (
    "#" +
    rgb
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function computeImageFeatures(img) {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d", { willReadFrequently: true });

  // 居中裁切为正方形
  const m = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = Math.floor(((img.naturalWidth || img.width) - m) / 2);
  const sy = Math.floor(((img.naturalHeight || img.height) - m) / 2);
  ctx.drawImage(img, sx, sy, m, m, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  // 1) 56 维 HSV 直方图 (低饱和8亮度桶 + 12H x 2S x 2V)
  const hist = new Float32Array(56);
  const gray = new Float32Array(size * size);
  const discMask = new Uint8Array(size * size);
  const rs = [];
  const gs = [];
  const bs = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const nx = (x - 63.5) / 63.5;
      const ny = (y - 63.5) / 63.5;
      const r = data[idx * 4] / 255;
      const g = data[idx * 4 + 1] / 255;
      const b = data[idx * 4 + 2] / 255;
      gray[idx] = 0.299 * r + 0.587 * g + 0.114 * b;

      if (nx * nx + ny * ny <= 0.88 * 0.88) {
        discMask[idx] = 1;
        rs.push(r * 255);
        gs.push(g * 255);
        bs.push(b * 255);

        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const diff = mx - mn;
        const sat = mx > 1e-4 ? diff / mx : 0;
        const val = mx;

        if (sat < 0.22) {
          const vb = Math.max(0, Math.min(7, Math.floor(val * 8)));
          hist[vb] += 1;
        } else {
          let hue = 0;
          if (mx === r) hue = ((g - b) / diff + 6) % 6;
          else if (mx === g) hue = (b - r) / diff + 2;
          else hue = (r - g) / diff + 4;
          hue = (hue / 6) % 1;
          const hb = Math.max(0, Math.min(11, Math.floor(hue * 12)));
          const sb = sat >= 0.55 ? 1 : 0;
          const vb = val >= 0.58 ? 1 : 0;
          hist[8 + hb * 4 + sb * 2 + vb] += 1;
        }
      }
    }
  }

  let sum = 0;
  for (let i = 0; i < 56; i++) sum += hist[i];
  if (sum > 0) for (let i = 0; i < 56; i++) hist[i] /= sum;

  // 2) 4x4 空间平均色块向量 (48维)
  const c4 = document.createElement("canvas");
  c4.width = 4;
  c4.height = 4;
  const ctx4 = c4.getContext("2d", { willReadFrequently: true });
  ctx4.drawImage(c, 0, 0, 4, 4);
  const d4 = ctx4.getImageData(0, 0, 4, 4).data;
  const grid48 = new Float32Array(48);
  for (let i = 0; i < 16; i++) {
    grid48[i * 3] = d4[i * 4] / 255;
    grid48[i * 3 + 1] = d4[i * 4 + 1] / 255;
    grid48[i * 3 + 2] = d4[i * 4 + 2] / 255;
  }

  // 3) 8x8 dHash
  const c9 = document.createElement("canvas");
  c9.width = 9;
  c9.height = 8;
  const ctx9 = c9.getContext("2d", { willReadFrequently: true });
  ctx9.drawImage(c, 0, 0, 9, 8);
  const d9 = ctx9.getImageData(0, 0, 9, 8).data;
  let dhash = "";
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const i0 = (row * 9 + col) * 4;
      const i1 = (row * 9 + col + 1) * 4;
      const l0 = 0.299 * d9[i0] + 0.587 * d9[i0 + 1] + 0.114 * d9[i0 + 2];
      const l1 = 0.299 * d9[i1] + 0.587 * d9[i1 + 1] + 0.114 * d9[i1 + 2];
      dhash += l1 > l0 ? "1" : "0";
    }
  }

  // 4) 边缘纹理复杂度
  let edgeSum = 0;
  let edgeCnt = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (!discMask[idx]) continue;
      const gx = x > 0 ? Math.abs(gray[idx] - gray[idx - 1]) : 0;
      const gy = y > 0 ? Math.abs(gray[idx] - gray[idx - size]) : 0;
      edgeSum += Math.hypot(gx, gy);
      edgeCnt++;
    }
  }
  const edge = edgeCnt > 0 ? edgeSum / edgeCnt : 0;

  // 5) 圆内中位色
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  const medianRgb = rs.length ? [Math.round(rs[mid]), Math.round(gs[mid]), Math.round(bs[mid])] : [180, 180, 180];

  return { hist56: hist, grid48, dhash, edge, medianRgb, medianHex: rgbToHex(medianRgb) };
}

function compareFeatures(q, ref) {
  // Bhattacharyya 巴氏系数 (0~1)
  let bc = 0;
  for (let i = 0; i < 56; i++) {
    bc += Math.sqrt(Math.max(0, q.hist56[i] * ref.hist56[i]));
  }
  const colorSim = Math.max(0, Math.min(1, bc));

  // 4x4 空间色块 L2 相似度
  let sq = 0;
  for (let i = 0; i < 48; i++) {
    const d = q.grid48[i] - ref.grid48[i];
    sq += d * d;
  }
  const rms = Math.sqrt(sq / 48);
  const spatialSim = Math.max(0, Math.min(1, 1 - rms / 0.55));

  // 64 位 dHash 汉明相似度
  let same = 0;
  for (let i = 0; i < 64; i++) {
    if (q.dhash[i] === ref.dhash[i]) same++;
  }
  const hashSim = same / 64;

  // 边缘纹理复杂度相似度
  const edgeDiff = Math.abs(q.edge - ref.edge);
  const edgeSim = Math.max(0, Math.min(1, 1 - edgeDiff / 0.14));

  const total = colorSim * 0.48 + spatialSim * 0.24 + hashSim * 0.18 + edgeSim * 0.10;
  return {
    total,
    colorSim,
    spatialSim,
    hashSim,
    edgeSim,
  };
}

export async function analyzeImageFromUrl(dataUrl, capsDb) {
  const img = await loadImage(dataUrl);
  const qFeats = computeImageFeatures(img);

  const ranked = capsDb
    .map((cap) => {
      const score = compareFeatures(qFeats, cap.features);
      return { cap, score };
    })
    .sort((a, b) => b.score.total - a.score.total);

  return {
    queryUrl: dataUrl,
    queryRgb: qFeats.medianRgb,
    queryHex: qFeats.medianHex,
    queryEdge: qFeats.edge,
    top: ranked.slice(0, 3),
    all: ranked,
  };
}

export async function analyzeImageFile(file, capsDb) {
  const dataUrl = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error("无法读取该图片文件"));
    fr.readAsDataURL(file);
  });
  return analyzeImageFromUrl(dataUrl, capsDb);
}
