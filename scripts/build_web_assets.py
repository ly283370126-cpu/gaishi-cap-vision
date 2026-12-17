import os
import json
import shutil
import numpy as np
from PIL import Image, ImageOps

ROOT = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling"
META_PATH = os.path.join(ROOT, "processed_tex", "cap_meta.json")
OUT_GLB = os.path.join(ROOT, "output", "glb")
OUT_RENDER = os.path.join(ROOT, "output", "renders")
WEB_PUB = os.path.join(ROOT, "web", "public")
os.makedirs(os.path.join(WEB_PUB, "models"), exist_ok=True)
os.makedirs(os.path.join(WEB_PUB, "thumbs"), exist_ok=True)
os.makedirs(os.path.join(WEB_PUB, "faces"), exist_ok=True)
os.makedirs(os.path.join(WEB_PUB, "data"), exist_ok=True)

SPEC_MAP = {
    "crown": {
        "category": "crown",
        "categoryName": "皇冠金属盖",
        "standard": "GB/T 13521 · 21齿",
        "outerDiaMm": 32.1,
        "topDiaMm": 26.2,
        "heightMm": 6.6,
        "material": "马口铁 + 清漆印刷 + PE 内垫",
        "craft": "冲压 21 齿波浪翻边裙边，密封内衬圈",
    },
    "water": {
        "category": "water",
        "categoryName": "饮用水轻量短盖",
        "standard": "29/25 轻量化短口",
        "outerDiaMm": 30.2,
        "topDiaMm": 22.8,
        "heightMm": 11.8,
        "material": "半透明 HDPE / PP 注塑",
        "craft": "同色模压浮雕顶面 + 防滑竖棱 + 断桥防盗环",
    },
    "soda": {
        "category": "soda",
        "categoryName": "碳酸/风味旋盖",
        "standard": "PCO 1881",
        "outerDiaMm": 30.4,
        "topDiaMm": 23.8,
        "heightMm": 14.8,
        "material": "HDPE / PP 注塑 + 顶面丝印",
        "craft": "96 齿锐利防滑竖棱 + 加宽防盗环 + 内塞密封环",
    },
}

BRAND_NOTES = {
    "rb_cola_248": "248mL 可回收玻璃瓶（RB）红底白字可口可乐经典标。",
    "rb_cola_200_new": "200mL 可回收玻璃瓶新法规版，含完整营养成分表与“净含量：200毫升”。",
    "rb_cola_200_old": "200mL 可回收玻璃瓶旧法规版，红底白边排布。",
    "rb_fanta": "芬达玻璃瓶银白底蓝字 RB 盖，含营养成分表。",
    "water_binglu": "冰露透明蓝色短盖，顶面模压“可口可乐中国”。",
    "water_chunyue_mk": "纯悦矿泉水紫色短盖，顶面模压水滴徽标与“可口可乐中国”。",
    "water_chunyue_pw": "纯悦纯净水半透明白短盖，顶面模压水滴徽标与“可口可乐中国”。",
    "cola_std": "可口可乐经典红旋盖，白色斜体可口可乐标志。",
    "cola_zero": "零度无糖炭黑旋盖，白色“可口可乐 · 零度”字样。",
    "yiquan_std": "怡泉亮黄旋盖，深色“怡泉®”标志。",
    "utc_current": "现行有效促销 UTC 亮黄旋盖，“揭金盖扫码 赢红包”。",
    "fanta_utc": "芬达蓝色 UTC 促销旋盖，白字菱形标识。",
    "fanta_zero_utc": "芬达无糖炭黑 UTC 旋盖，白底蓝字“芬达 无糖”。",
    "fanta_std": "芬达蓝色常规旋盖，白色斜框芬达标志。",
    "fanta_orange_std": "芬达橙味亮橙旋盖，蓝底橙字“芬达”标识。",
    "sprite_utc": "雪碧亮黄 UTC 促销旋盖，绿色“雪碧”字样。",
    "sprite_zero_utc": "雪碧无糖炭黑 UTC 旋盖，绿白“雪碧”字样。",
    "sprite_zero_std": "雪碧无糖炭黑常规旋盖，绿色爆裂星芒徽标。",
}

def compute_features(img_path):
    """提取浏览器端 JS 可完全一致复现的真实图像特征向量 (HSV直方图 + 8x8 dHash + 4x4 均值RGB + 边缘锐度)"""
    im = ImageOps.exif_transpose(Image.open(img_path)).convert("RGB")
    # 中心圆形裁剪至 128x128 避开背景角
    w, h = im.size
    m = min(w, h)
    im_sq = im.crop(((w - m)//2, (h - m)//2, (w + m)//2, (h + m)//2)).resize((128, 128), Image.Resampling.BILINEAR)
    arr = np.asarray(im_sq, dtype=np.float32) / 255.0

    yy, xx = np.mgrid[0:128, 0:128]
    rr = np.hypot((xx - 63.5)/63.5, (yy - 63.5)/63.5)
    disc = rr <= 0.88

    # 1) RGB 转 HSV (12 H x 4 S x 3 V -> 144 维归一化直方图，其中低饱和单列保证黑白灰准确区分)
    r, g, b = arr[:,:,0], arr[:,:,1], arr[:,:,2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    diff = mx - mn
    sat = np.where(mx > 1e-4, diff / np.maximum(mx, 1e-4), 0.0)
    val = mx
    hue = np.zeros_like(mx)
    nz = diff > 1e-4
    rm = nz & (mx == r)
    gm = nz & (mx == g)
    bm = nz & (mx == b)
    hue[rm] = ((g[rm] - b[rm]) / diff[rm]) % 6.0
    hue[gm] = ((b[gm] - r[gm]) / diff[gm]) + 2.0
    hue[bm] = ((r[bm] - g[bm]) / diff[bm]) + 4.0
    hue = (hue / 6.0) % 1.0

    # 分桶: 低饱和(S<0.22)用 8 个亮度桶，彩色用 12 H x 2 S x 2 V = 48 桶 -> 总计 56 维紧凑 HSV 直方图
    hist = np.zeros(56, dtype=np.float32)
    h_d, s_d, v_d = hue[disc], sat[disc], val[disc]
    achrom = s_d < 0.22
    if achrom.any():
        vb = np.clip((v_d[achrom] * 8).astype(int), 0, 7)
        for k in vb:
            hist[k] += 1.0
    chrom = ~achrom
    if chrom.any():
        hb = np.clip((h_d[chrom] * 12).astype(int), 0, 11)
        sb = (s_d[chrom] >= 0.55).astype(int)
        vb = (v_d[chrom] >= 0.58).astype(int)
        for idx in (8 + hb * 4 + sb * 2 + vb):
            hist[idx] += 1.0
    s_sum = hist.sum()
    if s_sum > 0:
        hist /= s_sum

    # 2) 4x4 空间平均色块向量 (48 维 0-1)
    im4 = np.asarray(im_sq.resize((4, 4), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    grid4 = [round(float(x), 4) for x in im4.ravel()]

    # 3) 8x8 dHash (9x8 灰度比较)
    g98 = np.asarray(im_sq.convert("L").resize((9, 8), Image.Resampling.BILINEAR), dtype=np.float32)
    bits = []
    for row in range(8):
        for col in range(8):
            bits.append("1" if g98[row, col + 1] > g98[row, col] else "0")
    dhash = "".join(bits)

    # 4) 边缘纹理复杂度 (用于辅助区分印刷密集 RB 盖 / 丝印盖 / 素面模压水盖)
    gray = 0.299 * r + 0.587 * g + 0.114 * b
    gx = np.abs(np.diff(gray, axis=1, prepend=gray[:, :1]))
    gy = np.abs(np.diff(gray, axis=0, prepend=gray[:1, :]))
    edge_density = float(np.mean(np.hypot(gx, gy)[disc]))

    # 5) 代表性主色 (圆内 K-means-like 简易2色: 基色 + 辅助高亮/logo色)
    rgb_d = arr[disc]
    mean_rgb = [int(round(float(x) * 255)) for x in np.median(rgb_d, axis=0)]
    return {
        "hist56": [round(float(x), 5) for x in hist],
        "grid48": grid4,
        "dhash": dhash,
        "edge": round(edge_density, 5),
        "medianRgb": mean_rgb,
    }

def main():
    meta = json.load(open(META_PATH, encoding="utf-8"))
    ordered = sorted(meta.values(), key=lambda x: x["seq"])
    glb_files = os.listdir(OUT_GLB)

    records = []
    for info in ordered:
        seq = info["seq"]
        cid = info["id"]
        ctype = info["type"]
        spec = dict(SPEC_MAP[ctype])
        if ctype == "soda":
            spec["heightMm"] = info["extra"].get("height_mm", 14.8)
            spec["ribs"] = info["extra"].get("ribs", 96)
        elif ctype == "water":
            spec["ribs"] = info["extra"].get("ribs", 84)
        else:
            spec["teeth"] = info["extra"].get("teeth", 21)

        # 复制 GLB 到 ASCII 安全命名 (避免 URL 编码问题)
        src_glb = next(f for f in glb_files if f.startswith(f"{seq}_{cid}_") and f.endswith(".glb"))
        dst_glb = f"{seq}_{cid}.glb"
        shutil.copy2(os.path.join(OUT_GLB, src_glb), os.path.join(WEB_PUB, "models", dst_glb))

        # 缩略图 (压缩至 480px 宽 jpg 加快加载)
        r_src = os.path.join(OUT_RENDER, f"{seq}_{cid}.png")
        rim = Image.open(r_src).convert("RGB")
        rim.thumbnail((520, 420), Image.Resampling.LANCZOS)
        thumb_name = f"{seq}_{cid}.jpg"
        rim.save(os.path.join(WEB_PUB, "thumbs", thumb_name), quality=88)

        # 顶面参考图 (用于分析比对面板展示 + 特征提取)
        face_src = info.get("face_tex") if ctype == "soda" else info["top_tex"]
        fim = Image.open(face_src).convert("RGBA")
        # 垫浅暖灰底存 jpg 方便浏览器显示
        bg = Image.new("RGBA", fim.size, (242, 241, 238, 255))
        bg.alpha_composite(fim)
        face_rgb = bg.convert("RGB")
        face_rgb_sm = face_rgb.resize((384, 384), Image.Resampling.LANCZOS)
        face_name = f"{seq}_{cid}.jpg"
        face_out = os.path.join(WEB_PUB, "faces", face_name)
        face_rgb_sm.save(face_out, quality=90)

        feats = compute_features(face_src)
        base_rgb = info["extra"].get("base_rgb", [180, 180, 180])
        base_hex = "#{:02X}{:02X}{:02X}".format(*base_rgb)

        records.append({
            "seq": seq,
            "id": cid,
            "label": info["label"],
            "note": BRAND_NOTES.get(cid, ""),
            "modelUrl": f"./models/{dst_glb}",
            "thumbUrl": f"./thumbs/{thumb_name}",
            "faceUrl": f"./faces/{face_name}",
            "baseHex": base_hex,
            "baseRgb": base_rgb,
            "swatchRgb": feats["medianRgb"],
            "spec": spec,
            "features": feats,
        })
        print(f"PACKED {seq} {cid}")

    db_path = os.path.join(WEB_PUB, "data", "caps_db.json")
    with open(db_path, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
    print(f"Saved DB ({len(records)} caps): {db_path}")

if __name__ == "__main__":
    main()
