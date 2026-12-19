#!/usr/bin/env python3
# CP Screens: draws the app icon and connector icon (our own artwork).
# A screen on a stand with three bars, one for each output: audience (white),
# stage (amber) and stream (key green). The toolbar mark in Style.swift
# (CPScreensLogo) uses the same shapes and colours.
# Usage: python3 Tools/make_icon.py   (needs Pillow: pip3 install pillow)
# Writes Design/app-icon-1024.png, Design/mark-512.png and Resources/AppIcon.icns.
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
TILE = (14, 23, 38, 255)        # #0E1726
FRAME = (226, 232, 240, 255)    # #E2E8F0
GLASS = (21, 32, 51, 255)       # #152033
BARS = [(248, 250, 252, 255), (245, 165, 36, 255), (34, 197, 94, 255)]  # audience, stage, stream
STAND = (100, 116, 139, 255)    # #64748B
S = 4  # supersample


def art(d, ox, oy, k):
    """The mark in a 1000 unit box at (ox, oy), scaled by k."""
    def R(x0, y0, x1, y1, r, fill):
        d.rounded_rectangle([ox + x0 * k, oy + y0 * k, ox + x1 * k, oy + y1 * k], radius=r * k, fill=fill)
    R(100, 150, 900, 680, 70, FRAME)       # screen
    R(140, 190, 860, 640, 40, GLASS)       # glass
    for i, c in enumerate(BARS):           # three outputs
        y = 255 + i * 130
        R(210, y, 790 - i * 120, y + 70, 35, c)
    R(440, 680, 560, 790, 0, STAND)        # neck
    R(280, 780, 720, 850, 35, STAND)       # foot


def icon(px):
    big = px * S
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    m = big * 100 / 1024                   # macOS icon tile 100...924 of 1024
    d.rounded_rectangle([m, m, big - m, big - m], radius=big * 185 / 1024, fill=TILE)
    inner = big - 2 * m
    art(d, m + inner * 0.12, m + inner * 0.12, inner * 0.76 / 1000)
    return im.resize((px, px), Image.LANCZOS)


def mark(px):
    big = px * S
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    art(ImageDraw.Draw(im), 0, 0, big / 1000)
    return im.resize((px, px), Image.LANCZOS)


if __name__ == "__main__":
    (ROOT / "Design").mkdir(exist_ok=True)
    full = icon(1024)
    full.save(ROOT / "Design/app-icon-1024.png")
    connector = icon(512)
    connector.save(ROOT / "Design/mark-512.png")
    full.save(ROOT / "Resources/AppIcon.icns", sizes=[(16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024)])
    print("wrote Design/app-icon-1024.png, Design/mark-512.png, Resources/AppIcon.icns")
