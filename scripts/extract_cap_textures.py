import os
import json
from collections import deque
import numpy as np
from PIL import Image, ImageOps, ImageDraw, ImageFont, ImageFilter

REF_DIR = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\ref_images"
OUT_TEX = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\processed_tex"
CHECK_DIR = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\sheets"
os.makedirs(OUT_TEX, exist_ok=True)
os.makedirs(CHECK_DIR, exist_ok=True)

# 18款瓶盖定义
# inner_ratio: 顶面平面丝印区占检测圆半径的比例（用于平滑过渡至塑料纯色，避免把外圈锯齿/黑桌贴上去）
# mode: 'color' | 'white' | 'dark' | 'crown_red' | 'crown_white'
CAPS = [
    ("01", "rb_cola_248",      "可乐248mL RB盖",       "crown", "可乐248MLRB盖.jpg",        None,                    "crown_red",   {"teeth": 21, "base_rgb": [196, 30, 32],   "inner_ratio": 0.99}),
    ("02", "rb_cola_200_new",  "新法规可乐200mL RB盖", "crown", "新法规可乐200MLRB盖.jpg",  None,                    "crown_red",   {"teeth": 21, "base_rgb": [204, 42, 42],   "inner_ratio": 0.99}),
    ("03", "rb_cola_200_old",  "旧法规可乐200mL RB盖", "crown", "旧法规可乐200MLRB盖.jpg",  None,                    "crown_red",   {"teeth": 21, "base_rgb": [204, 44, 42],   "inner_ratio": 0.99}),
    ("04", "rb_fanta",         "芬达RB盖",             "crown", "芬达RB盖.jpg",             None,                    "crown_white", {"teeth": 21, "base_rgb": [224, 226, 228], "inner_ratio": 0.99}),

    ("05", "water_binglu",     "冰露水普盖",           "water", "冰露水普盖正面.jpg",       "冰露水普盖侧面.jpg",     "color",       {"ribs": 72, "height_mm": 11.8, "trans": 0.22, "base_rgb": [42, 92, 232],   "inner_ratio": 0.78}),
    ("06", "water_chunyue_mk", "纯悦矿泉水普盖",       "water", "纯悦矿泉水普盖正面.jpg",   "纯悦矿泉水普盖侧面.jpg", "color",       {"ribs": 84, "height_mm": 11.8, "trans": 0.14, "base_rgb": [108, 56, 214],  "inner_ratio": 0.76}),
    ("07", "water_chunyue_pw", "纯悦纯净水普盖",       "water", "纯悦纯净水普盖正面.jpg",   "纯悦纯净水普盖侧面.jpg", "white",       {"ribs": 84, "height_mm": 11.8, "trans": 0.28, "base_rgb": [242, 244, 246], "inner_ratio": 0.76}),

    ("08", "cola_std",         "可乐普盖",             "soda",  "可乐普盖正面.jpg",         "可乐普盖侧面.jpg",       "color",       {"ribs": 120, "height_mm": 14.8, "base_rgb": [222, 28, 28],   "inner_ratio": 0.78}),
    ("09", "cola_zero",        "零度可乐普盖",         "soda",  "零度可乐普盖正面.jpg",     "零度可乐普盖侧面.jpg",   "dark",        {"ribs": 96, "height_mm": 13.8, "base_rgb": [26, 28, 32],    "inner_ratio": 0.72}),
    ("10", "yiquan_std",       "怡泉普盖",             "soda",  "怡泉普盖正面.jpg",         "怡泉普盖侧面.jpg",       "color",       {"ribs": 96, "height_mm": 14.6, "base_rgb": [248, 208, 12],  "inner_ratio": 0.74}),
    ("11", "utc_current",      "现行有效UTC盖",        "soda",  "现行有效UTC盖正面.jpg",    "现行有效UTC盖侧面.jpg",  "color",       {"ribs": 96, "height_mm": 14.6, "base_rgb": [248, 200, 14],  "inner_ratio": 0.72}),
    ("12", "fanta_utc",        "芬达UTC盖",            "soda",  "芬达UTC盖正面.jpg",        "芬达UTC盖侧面.jpg",      "color",       {"ribs": 96, "height_mm": 14.8, "base_rgb": [28, 90, 232],   "inner_ratio": 0.75}),
    ("13", "fanta_zero_utc",   "芬达无糖UTC盖",        "soda",  "芬达无糖UTC盖正面.jpg",    "芬达无糖UTC盖侧面.jpg",  "dark",        {"ribs": 96, "height_mm": 13.8, "base_rgb": [24, 26, 30],    "inner_ratio": 0.74}),
    ("14", "fanta_std",        "芬达普盖",             "soda",  "芬达普盖正面.jpg",         "芬达普盖侧面.jpg",       "color",       {"ribs": 96, "height_mm": 14.8, "base_rgb": [26, 86, 228],   "inner_ratio": 0.74}),
    ("15", "fanta_orange_std", "芬达橙普盖",           "soda",  "芬达橙普盖正面.jpg",       "芬达橙普盖侧面.jpg",     "color",       {"ribs": 96, "height_mm": 14.8, "base_rgb": [242, 104, 12],  "inner_ratio": 0.74}),
    ("16", "sprite_utc",       "雪碧UTC盖",            "soda",  "雪碧UTC盖正面.jpg",        "雪碧UTC盖侧面.jpg",      "color",       {"ribs": 96, "height_mm": 14.8, "base_rgb": [248, 208, 16],  "inner_ratio": 0.74}),
    ("17", "sprite_zero_utc",  "雪碧无糖UTC盖",        "soda",  "雪碧无糖UTC盖正面.jpg",    "雪碧无糖UTC盖侧面.jpg",  "dark",        {"ribs": 96, "height_mm": 13.8, "base_rgb": [24, 26, 30],    "inner_ratio": 0.69}),
    ("18", "sprite_zero_std",  "雪碧无糖普盖",         "soda",  "雪碧无糖普盖正面.jpg",    "雪碧无糖普盖侧面.jpg",  "dark",        {"ribs": 96, "height_mm": 13.8, "base_rgb": [24, 26, 30],    "inner_ratio": 0.67}),
]

def largest_central_component(mask):
    """纯numpy/python BFS找最大且靠中心的连通分量，彻底过滤边角噪点"""
    h, w = mask.shape
    vis = np.zeros_like(mask, dtype=np.bool_)
    best_score = -1.0
    best_box = None
    cy0, cx0 = h * 0.5, w * 0.5
    ys_all, xs_all = np.where(mask)
    if len(xs_all) < 50:
        return None
    for y0, x0 in zip(ys_all, xs_all):
        if vis[y0, x0]:
            continue
        q = deque([(int(y0), int(x0))])
        vis[y0, x0] = True
        minx = maxx = int(x0)
        miny = maxy = int(y0)
        cnt = 0
        sx = sy = 0
        while q:
            y, x = q.popleft()
            cnt += 1
            sx += x; sy += y
            if x < minx: minx = x
            if x > maxx: maxx = x
            if y < miny: miny = y
            if y > maxy: maxy = y
            if y > 0 and mask[y-1, x] and not vis[y-1, x]:
                vis[y-1, x] = True; q.append((y-1, x))
            if y+1 < h and mask[y+1, x] and not vis[y+1, x]:
                vis[y+1, x] = True; q.append((y+1, x))
            if x > 0 and mask[y, x-1] and not vis[y, x-1]:
                vis[y, x-1] = True; q.append((y, x-1))
            if x+1 < w and mask[y, x+1] and not vis[y, x+1]:
                vis[y, x+1] = True; q.append((y, x+1))
        if cnt < 120:
            continue
        ccx = sx / cnt
        ccy = sy / cnt
        # 距画面中心的距离惩罚
        dist_n = np.hypot((ccx - cx0) / (w * 0.5), (ccy - cy0) / (h * 0.5))
        score = cnt * max(0.25, 1.2 - dist_n)
        if score > best_score:
            best_score = score
            best_box = (minx, miny, maxx, maxy, ccx, ccy, cnt)
    return best_box

def detect_circle(im_rgb, mode):
    W, H = im_rgb.size
    sw = 280
    sh = max(1, int(H * sw / W))
    small = im_rgb.resize((sw, sh), Image.Resampling.BILINEAR)
    arr = np.asarray(small, dtype=np.float32)

    # HSV 饱和度 S 与亮度 V
    mx = arr.max(axis=2)
    mn = arr.min(axis=2)
    sat = np.where(mx > 1.0, (mx - mn) / np.maximum(mx, 1.0), 0.0)
    gray = 0.299 * arr[:,:,0] + 0.587 * arr[:,:,1] + 0.114 * arr[:,:,2]

    # 边缘中位灰度作为桌面参考
    b_vals = np.concatenate([gray[:10,:].ravel(), gray[-10:,:].ravel(), gray[:,:10].ravel(), gray[:,-10:].ravel()])
    bg_g = float(np.median(b_vals))

    if mode == "color":
        # 红/黄/蓝/橙/紫 塑料盖饱和度极高（桌面灰黑接近0）
        mask = (sat > 0.30) & (mx > 60)
        m = np.asarray(Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))) > 127
        comp = largest_central_component(m)
        if comp:
            x0, y0, x1, y1, ccx, ccy, _ = comp
            cx = (x0 + x1) * 0.5 / sw
            cy = (y0 + y1) * 0.5 / sh
            r = max(x1 - x0, y1 - y0) * 0.5 / sw * W / min(W, H) * 1.01
            return cx, cy, r

    if mode == "crown_red":
        # 红底白字皇冠盖：红色高饱和 + 内部白色文字（用形态学闭操作或外包络即可）
        mask = (arr[:,:,0] > arr[:,:,1] * 1.35) & (arr[:,:,0] > arr[:,:,2] * 1.35) & (arr[:,:,0] > 95)
        # 略膨胀连接白字缝隙
        m_img = Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))
        comp = largest_central_component(np.asarray(m_img) > 127)
        if comp:
            x0, y0, x1, y1, _, _, _ = comp
            cx = (x0 + x1) * 0.5 / sw
            cy = (y0 + y1) * 0.5 / sh
            r = max(x1 - x0, y1 - y0) * 0.5 / sw * W / min(W, H) * 1.02
            return cx, cy, r

    if mode in ("white", "crown_white"):
        # 白/银盖子亮度明显高于灰黑桌面
        thr = max(bg_g + 48.0, 145.0)
        mask = (gray > thr) & (sat < 0.45)
        # 仅皇冠银盖允许贴到边缘，纯悦白盖中心偏上
        if mode == "crown_white":
            # 略收缩切断桌边反光，再闭运算连起蓝色芬达字
            m_img = Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
            comp = largest_central_component(np.asarray(m_img) > 127)
        else:
            m_img = Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
            comp = largest_central_component(np.asarray(m_img) > 127)
        if comp:
            x0, y0, x1, y1, _, _, _ = comp
            cx = (x0 + x1) * 0.5 / sw
            cy = (y0 + y1) * 0.5 / sh
            r = ((x1 - x0) + (y1 - y0)) * 0.25 / sw * W / min(W, H) * 1.02
            return cx, cy, r

    if mode == "dark":
        # 4款黑盖：用中心高对比 logo（白字/蓝块/绿星芒）精确锁死圆心，再用径向灰度梯度找真实外圆!
        # 先在中心60%区域找明显亮于桌面的像素（logo）
        yy, xx = np.mgrid[0:sh, 0:sw]
        mid = ((xx - sw*0.5)/(sw*0.30))**2 + ((yy - sh*0.5)/(sh*0.30))**2 < 1.0
        logo_mask = mid & (((gray > bg_g + 42.0) & (gray > 125)) | ((sat > 0.35) & (mx > 95)))
        m_img = Image.fromarray((logo_mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
        comp = largest_central_component(np.asarray(m_img) > 127)
        if comp:
            x0, y0, x1, y1, ccx, ccy, _ = comp
            lcx = (x0 + x1) * 0.5
            lcy = (y0 + y1) * 0.5
            logo_r = max(x1 - x0, y1 - y0) * 0.5
            # 黑盖丝印圆占整盖直径比例不同，用径向边缘梯度的峰值确认真实半径!
            # 在 [logo_r*1.15, min(sw*0.46, logo_r*3.2)] 范围内搜索圆形环上的高频锯齿方差/梯度均值
            gx = np.abs(np.diff(gray, axis=1, prepend=gray[:, :1]))
            gy = np.abs(np.diff(gray, axis=0, prepend=gray[:1, :]))
            grad = np.hypot(gx, gy)
            thetas = np.linspace(0, 2*np.pi, 72, endpoint=False)
            cos_t, sin_t = np.cos(thetas), np.sin(thetas)
            r_min = max(int(logo_r * 1.12), 18)
            r_max = min(int(sw * 0.45), int(logo_r * 3.0))
            if r_max <= r_min + 5:
                r_max = int(sw * 0.42)
            # 先按“锯齿环边界梯度峰值”寻找最外圈突变处
            scores = []
            rs = list(range(r_min, r_max + 1))
            for rr in rs:
                px = np.clip(np.round(lcx + rr * cos_t).astype(int), 0, sw - 1)
                py = np.clip(np.round(lcy + rr * sin_t).astype(int), 0, sh - 1)
                g_ring = grad[py, px]
                scores.append(float(np.median(g_ring)))
            scores = np.array(scores)
            # 平滑一下取最显著外圈峰
            if len(scores) >= 5:
                k = np.ones(3)/3.0
                s_sm = np.convolve(scores, k, mode="same")
                best_i = int(np.argmax(s_sm))
                est_r = rs[best_i] * 1.03
            else:
                est_r = logo_r * 1.85
            return lcx / sw, lcy / sh, est_r / sw * W / min(W, H)

    return 0.5, 0.5, 0.25

# 若某些极端黑盖/满幅盖经复查需要像素微调，可在此填入 (cx_n, cy_n, r_n) 精确覆盖
MANUAL_OVERRIDES = {
    "rb_cola_248":      (0.504, 0.512, 0.242),
    "rb_cola_200_new":  (0.525, 0.548, 0.280),
    "rb_cola_200_old":  (0.484, 0.529, 0.195),
    "rb_fanta":         (0.432, 0.492, 0.335),
    "water_chunyue_pw": (0.460, 0.483, 0.305),
    "cola_std":         (0.490, 0.532, 0.200),
    "yiquan_std":       (0.518, 0.558, 0.258),
    "utc_current":      (0.524, 0.550, 0.123),
    "fanta_zero_utc":   (0.512, 0.476, 0.240),
    "sprite_utc":       (0.508, 0.520, 0.202),
    "sprite_zero_std":  (0.490, 0.468, 0.158),
}

def make_bump_from_crop(crop_rgb):
    arr = np.asarray(crop_rgb, dtype=np.float32)
    gray = 0.299 * arr[:,:,0] + 0.587 * arr[:,:,1] + 0.114 * arr[:,:,2]
    # 柔和去噪保留注塑圆润笔画，避免颗粒麻点
    g_clean = Image.fromarray(np.clip(gray, 0, 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.GaussianBlur(radius=1.2))
    gc_arr = np.asarray(g_clean, dtype=np.float32)
    blur = np.asarray(g_clean.filter(ImageFilter.GaussianBlur(radius=32)), dtype=np.float32)
    hp = gc_arr - blur
    std = max(float(np.std(hp)), 1.0)
    # 软阈值压缩极小背景起伏 (tanh 平滑，绝无硬断层麻点!)
    soft = np.tanh(hp / (std * 1.15)) * np.clip(np.abs(hp) / (std * 0.55), 0.0, 1.0)
    hp_norm = np.clip(128.0 + soft * 92.0, 0, 255).astype(np.float32)
    h, w = hp_norm.shape
    yy, xx = np.mgrid[0:h, 0:w]
    rr = np.hypot((xx - w*0.5)/(w*0.5), (yy - h*0.5)/(h*0.5))
    fade = np.clip((0.72 - rr) / 0.09, 0.0, 1.0)
    final = (128.0 + (hp_norm - 128.0) * fade).astype(np.uint8)
    return Image.fromarray(final, mode="L").filter(ImageFilter.GaussianBlur(radius=1.4))

def main():
    meta = {}
    font_path = r"C:\Windows\Fonts\msyh.ttc"
    font = ImageFont.truetype(font_path, 20) if os.path.exists(font_path) else ImageFont.load_default()

    cols, rows = 6, 3
    cw, ch = 360, 420
    sheet = Image.new("RGB", (cols * cw, rows * ch), (242, 242, 244))
    sd = ImageDraw.Draw(sheet)

    for idx, (seq, cid, label, ctype, front_fn, side_fn, mode, extra) in enumerate(CAPS):
        fpath = os.path.join(REF_DIR, front_fn)
        im = ImageOps.exif_transpose(Image.open(fpath)).convert("RGB")
        W, H = im.size
        if cid in MANUAL_OVERRIDES:
            cx_n, cy_n, r_n = MANUAL_OVERRIDES[cid]
        else:
            cx_n, cy_n, r_n = detect_circle(im, mode)

        cx = cx_n * W
        cy = cy_n * H
        r = r_n * min(W, H)

        # 裁剪方形 -> 1024x1024
        side_px = max(2, int(round(2 * r)))
        box = (int(round(cx - r)), int(round(cy - r)), int(round(cx - r)) + side_px, int(round(cy - r)) + side_px)
        crop = Image.new("RGB", (side_px, side_px), tuple(extra["base_rgb"]))
        sx0, sy0 = max(0, box[0]), max(0, box[1])
        sx1, sy1 = min(W, box[2]), min(H, box[3])
        if sx1 > sx0 and sy1 > sy0:
            crop.paste(im.crop((sx0, sy0, sx1, sy1)), (sx0 - box[0], sy0 - box[1]))
        crop1024 = crop.resize((1024, 1024), Image.Resampling.LANCZOS)

        yy, xx = np.mgrid[0:1024, 0:1024]
        rr = np.hypot((xx - 511.5) / 511.5, (yy - 511.5) / 511.5)

        # 1) 皇冠盖 top 贴图（完整保留印刷齿边）
        base_c = np.array(extra["base_rgb"], dtype=np.float32)
        c_arr = np.asarray(crop1024, dtype=np.float32)
        # 皇冠盖背景外填 base_rgb 防黑边
        alpha = np.clip((0.99 - rr) / 0.025, 0.0, 1.0)
        rgba_arr = np.dstack([c_arr.astype(np.uint8), (alpha * 255).astype(np.uint8)])
        rgba_arr[rr > 0.99, :3] = base_c.astype(np.uint8)
        top_path = os.path.join(OUT_TEX, f"{seq}_{cid}_top.png")
        Image.fromarray(rgba_arr, mode="RGBA").save(top_path)

        # 2) 碳酸旋盖 face 贴图：只保留内部丝印圆盘(inner_ratio)，外圈无缝融入真实基础塑料色!
        face_path = None
        if ctype == "soda":
            ir = extra.get("inner_ratio", 0.78)
            fade = np.clip((ir - rr) / 0.07, 0.0, 1.0)[..., None]
            # 采样圆盘边缘环带色与预设基础色轻微融合，避免色差硬圈
            ring = (rr >= ir - 0.14) & (rr <= ir - 0.05)
            if ring.any():
                r_px = c_arr[ring]
                # 过滤阴影/桌面异常暗像素，只保留与盖体基础色相近的像素
                good = np.linalg.norm(r_px - base_c, axis=1) < 85.0
                ring_rgb = np.median(r_px[good], axis=0) if good.sum() > 20 else base_c
            else:
                ring_rgb = base_c
            # 对塑料基底做柔和保真融合: 外围取 ring_rgb 和 base_c 的稳健色 (对黑盖避免泛灰，取较深色)
            if cid in ("cola_zero", "fanta_zero_utc", "sprite_zero_utc", "sprite_zero_std"):
                edge_rgb = base_c
                # 更强力但平滑的颗粒去斑: 9x9 中值去除闪光砂点，保留实心Logo文字/图标
                sm = np.asarray(crop1024.filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.GaussianBlur(radius=0.6)), dtype=np.float32)
                lum_s = 0.299 * sm[:,:,0] + 0.587 * sm[:,:,1] + 0.114 * sm[:,:,2]
                mx_s = sm.max(axis=2); mn_s = sm.min(axis=2)
                sat_s = np.where(mx_s > 1, (mx_s - mn_s)/np.maximum(mx_s, 1), 0)
                if cid in ("cola_zero", "sprite_zero_utc"):
                    # 统计中心 0.55 区域以外环带背景均值作为自适应压黑基准
                    # 只有足够明亮(实心白字)或明显带色(绿/蓝)的像素保留，其余灰斑压纯炭黑
                    bg_p = np.clip((206.0 - lum_s) / 22.0, 0.0, 1.0) * np.clip((0.20 - sat_s) / 0.07, 0.0, 1.0)
                    # 用极强外缘抑制去掉任何边缘锯齿亮环
                    ring_sup = np.clip((rr - (ir - 0.12)) / 0.06, 0.0, 1.0) * np.clip((0.22 - sat_s) / 0.08, 0.0, 1.0)
                    bg_w = np.maximum(bg_p, ring_sup)
                    # 将保留的白色/绿色丝印提纯明亮
                    c_arr_adj = sm * (1.0 - bg_w[..., None]) + base_c * bg_w[..., None]
                elif cid == "fanta_zero_utc":
                    bg_p = np.clip((195.0 - lum_s) / 24.0, 0.0, 1.0) * np.clip((0.18 - sat_s) / 0.07, 0.0, 1.0)
                    ring_sup = np.clip((rr - (ir - 0.10)) / 0.05, 0.0, 1.0) * np.clip((0.20 - sat_s) / 0.08, 0.0, 1.0)
                    bg_w = np.maximum(bg_p, ring_sup)
                    c_arr_adj = sm * (1.0 - bg_w[..., None]) + base_c * bg_w[..., None]
                else:
                    # 雪碧无糖普盖仅保留绿色星芒，其余全黑
                    bg_w = np.clip((0.21 - sat_s) / 0.06, 0.0, 1.0)
                    c_arr_adj = sm * (1.0 - bg_w[..., None]) + base_c * bg_w[..., None]
            else:
                edge_rgb = 0.50 * ring_rgb + 0.50 * base_c
                # 对红/黄/蓝/橙彩色盖轻微增强色彩浓郁度和对比度，消除实拍发淡
                mean_c = c_arr.mean(axis=2, keepdims=True)
                c_arr_adj = np.clip(mean_c + (c_arr - mean_c) * 1.24, 0, 255)
                # 轻压过高亮度，使黄色“怡泉/雪碧/现行有效UTC”及红色“可口可乐”字迹锐利饱满
                c_arr_adj = np.clip((c_arr_adj / 255.0) ** 1.12 * 255.0, 0, 255)
                extra["sampled_rgb"] = [int(round(v)) for v in edge_rgb]
            blended = c_arr_adj * fade + edge_rgb * (1.0 - fade)
            face_path = os.path.join(OUT_TEX, f"{seq}_{cid}_face.png")
            Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8), mode="RGB").save(face_path)

        # 3) 水盖 bump 浮雕图
        bump_path = None
        if ctype == "water":
            bmp = make_bump_from_crop(crop1024)
            bump_path = os.path.join(OUT_TEX, f"{seq}_{cid}_bump.png")
            bmp.save(bump_path)

        meta[cid] = {
            "seq": seq, "id": cid, "label": label, "type": ctype,
            "front_img": front_fn, "side_img": side_fn,
            "circle_norm": [round(cx_n, 4), round(cy_n, 4), round(r_n, 4)],
            "top_tex": top_path, "face_tex": face_path, "bump_tex": bump_path,
            "extra": extra,
        }

        rc, cc = divmod(idx, cols)
        x0, y0 = cc * cw, rc * ch
        prev = im.copy()
        dr = ImageDraw.Draw(prev)
        lw = max(4, int(min(W, H) * 0.009))
        dr.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(255, 55, 55), width=lw)
        ir = extra.get("inner_ratio", 0.78)
        if ctype != "crown":
            dr.ellipse([cx - r*ir, cy - r*ir, cx + r*ir, cy + r*ir], outline=(50, 220, 110), width=max(2, lw//2))
        vr = r * 1.28
        vx0, vy0 = max(0, int(cx - vr)), max(0, int(cy - vr))
        vx1, vy1 = min(W, int(cx + vr)), min(H, int(cy + vr))
        p_crop = prev.crop((vx0, vy0, vx1, vy1))
        p_crop.thumbnail((cw - 24, 180))
        sheet.paste(p_crop, (x0 + (cw - p_crop.width)//2, y0 + 8))

        t_prev = Image.open(face_path).convert("RGB") if ctype == "soda" else (Image.open(bump_path).convert("RGB") if ctype == "water" else Image.fromarray(rgba_arr, mode="RGBA").convert("RGB"))
        t_prev.thumbnail((180, 180))
        sheet.paste(t_prev, (x0 + (cw - t_prev.width)//2, y0 + 196))

        sd.rectangle([x0 + 2, y0 + 2, x0 + cw - 3, y0 + ch - 3], outline=(205, 205, 208), width=1)
        sd.text((x0 + 10, y0 + ch - 32), f"{seq} {label}", fill=(25, 25, 28), font=font)
        print(f"OK {seq} {cid:18s} circle=({cx_n:.3f}, {cy_n:.3f}, r={r_n:.3f})")

    with open(os.path.join(OUT_TEX, "cap_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    out_sheet = os.path.join(CHECK_DIR, "tex_verify_sheet_v2.jpg")
    sheet.save(out_sheet, quality=90)
    print("Saved:", out_sheet)

if __name__ == "__main__":
    main()
