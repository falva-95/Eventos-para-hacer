#!/usr/bin/env python3
"""Genera los iconos de la PWA Eventos: hoja de calendario crema sobre fondo teal.

Uso: python3 scripts/make-icons.py  (escribe en public/icons/)
"""
from pathlib import Path
from PIL import Image, ImageDraw

TEAL = (13, 107, 107, 255)     # #0d6b6b
CREAM = (244, 241, 236, 255)   # #f4f1ec
SS = 4                          # supersampling para bordes suaves
OUT = Path(__file__).resolve().parent.parent / "public" / "icons"


def draw_glyph(d, cx, cy, w):
    """Dibuja la hoja de calendario centrada en (cx, cy) con ancho w (todo en px de lienzo)."""
    h = w * 0.92
    x0, y0 = cx - w / 2, cy - h / 2 + w * 0.04
    x1, y1 = x0 + w, y0 + h
    r = w * 0.14
    stroke = w * 0.075
    # Hoja: contorno crema
    d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=CREAM)
    inner = stroke
    head_h = h * 0.26
    d.rounded_rectangle([x0 + inner, y0 + head_h, x1 - inner, y1 - inner],
                        radius=max(r - inner, 1), fill=TEAL)
    # Anillas
    ring_w = w * 0.085
    ring_h = h * 0.22
    for fx in (0.3, 0.7):
        rx = x0 + w * fx
        d.rounded_rectangle([rx - ring_w / 2, y0 - ring_h * 0.45, rx + ring_w / 2, y0 + ring_h * 0.55],
                            radius=ring_w / 2, fill=CREAM, outline=TEAL, width=int(w * 0.03))
    # Grilla de dias 3x2, una celda destacada
    gx0, gx1 = x0 + inner + w * 0.1, x1 - inner - w * 0.1
    gy0, gy1 = y0 + head_h + h * 0.11, y1 - inner - h * 0.11
    cols, rows = 3, 2
    cell = min((gx1 - gx0) / cols, (gy1 - gy0) / rows)
    dot = cell * 0.52
    ox = (gx0 + gx1) / 2 - cell * cols / 2
    oy = (gy0 + gy1) / 2 - cell * rows / 2
    for j in range(rows):
        for i in range(cols):
            ccx, ccy = ox + cell * (i + 0.5), oy + cell * (j + 0.5)
            box = [ccx - dot / 2, ccy - dot / 2, ccx + dot / 2, ccy + dot / 2]
            if (i, j) == (2, 1):
                d.rounded_rectangle(box, radius=dot * 0.28, fill=CREAM)
            else:
                d.rounded_rectangle(box, radius=dot * 0.28, outline=CREAM, width=max(int(dot * 0.16), 1))


def make(size, maskable=False, rounded=True):
    S = size * SS
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable or not rounded:
        d.rectangle([0, 0, S, S], fill=TEAL)  # full-bleed
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=S * 0.22, fill=TEAL)
    # maskable: glifo dentro del 80% central (zona segura con margen); normal: 58% del lado
    glyph_w = S * (0.46 if maskable else 0.58)
    draw_glyph(d, S / 2, S / 2, glyph_w)
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    make(192).save(OUT / "icon-192.png", optimize=True)
    make(512).save(OUT / "icon-512.png", optimize=True)
    make(512, maskable=True).save(OUT / "icon-maskable-512.png", optimize=True)
    # iOS aplica su propia mascara y no admite transparencia: fondo completo
    make(180, rounded=False).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
    print("Iconos escritos en", OUT)


if __name__ == "__main__":
    main()
