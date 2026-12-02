# -*- coding: utf-8 -*-
"""Иконки для PWA: тот же стиль, что у ярлыка Excel."""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\kiril\Projects\yandex-finance"
OUT = os.path.join(ROOT, "icons")
os.makedirs(OUT, exist_ok=True)

S = 1024


def draw_icon(padding_ratio=0.0):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    top, bot = (30, 51, 92), (12, 24, 48)
    for y in range(S):
        t = y / (S - 1)
        c = tuple(int(a + (b - a) * t) for a, b in zip(top, bot))
        gd.line([(0, y), (S, y)], fill=c + (255,))

    pad = int(S * padding_ratio)
    inner = S - 2 * pad
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [pad, pad, pad + inner - 1, pad + inner - 1],
        radius=int(inner * 0.21),
        fill=255,
    )
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    # область контента сжимаем при padding
    def sc(v):
        return pad + int(v * inner / S)

    base = sc(872)
    bars = [(232, 132), (382, 205), (532, 288), (682, 372)]
    bw = int(110 * inner / S)
    radius = max(6, int(20 * inner / S))
    for i, (x, h) in enumerate(bars):
        color = (255, 192, 0, 255) if i == len(bars) - 1 else (169, 198, 232, 255)
        d.rounded_rectangle(
            [sc(x), base - int(h * inner / S), sc(x) + bw, base],
            radius=radius,
            fill=color,
        )

    d.rounded_rectangle(
        [sc(232), base + int(10 * inner / S), sc(792), base + int(26 * inner / S)],
        radius=max(4, int(8 * inner / S)),
        fill=(255, 255, 255, 70),
    )

    font = None
    for path in (r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf"):
        if os.path.exists(path):
            font = ImageFont.truetype(path, int(360 * inner / S))
            break
    d.text((sc(S // 2), sc(330)), "₽", font=font, fill=(255, 255, 255, 255), anchor="mm")
    return img


def save(img, name, size):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name), "PNG")


icon = draw_icon(0.0)
save(icon, "icon-512.png", 512)
save(icon, "icon-192.png", 192)
save(icon, "apple-touch-icon.png", 180)
save(icon, "favicon-32.png", 32)

maskable = draw_icon(0.14)
save(maskable, "icon-512-maskable.png", 512)

print("ICONS OK")
for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(os.path.join(OUT, f)))
