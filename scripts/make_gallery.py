import os
import json
from PIL import Image, ImageDraw, ImageFont

meta = json.load(open(r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\processed_tex\cap_meta.json", encoding="utf-8"))
ordered = sorted(meta.values(), key=lambda x: x["seq"])
rdir = r"C:\Users\李闫\.gemini\antigravity\scratch\gaizi_modeling\output\renders"
font_path = r"C:\Windows\Fonts\msyh.ttc"
font = ImageFont.truetype(font_path, 26)
font_sm = ImageFont.truetype(font_path, 19)

def make_gallery(items, out_name):
    cw, ch = 640, 530
    cols, rows = 3, 3
    canvas = Image.new("RGB", (cols * cw, rows * ch), (242, 241, 238))
    dr = ImageDraw.Draw(canvas)
    type_map = {
        "crown": "皇冠金属盖 · 21齿",
        "water": "轻量短盖 · 模压浮雕",
        "soda":  "旋盖 · PCO 1881",
    }
    for i, info in enumerate(items):
        r, c = divmod(i, cols)
        x0, y0 = c * cw, r * ch
        p = os.path.join(rdir, f"{info['seq']}_{info['id']}.png")
        im = Image.open(p).convert("RGB")
        im.thumbnail((cw - 24, ch - 68), Image.Resampling.LANCZOS)
        canvas.paste(im, (x0 + (cw - im.width) // 2, y0 + 10))
        dr.rectangle([x0 + 6, y0 + 6, x0 + cw - 7, y0 + ch - 7], outline=(214, 212, 208), width=1)
        dr.text((x0 + 20, y0 + ch - 50), f"{info['seq']}  {info['label']}", fill=(26, 26, 28), font=font)
        tag = type_map[info["type"]]
        tw = dr.textlength(tag, font=font_sm)
        dr.text((x0 + cw - tw - 20, y0 + ch - 44), tag, fill=(116, 116, 120), font=font_sm)
    op = os.path.join(rdir, out_name)
    canvas.save(op, quality=92)
    print("Saved:", op)

make_gallery(ordered[:9], "01_图鉴_01至09.png")
make_gallery(ordered[9:], "02_图鉴_10至18.png")
