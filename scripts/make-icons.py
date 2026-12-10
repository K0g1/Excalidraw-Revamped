#!/usr/bin/env python3
"""Regenerate the four committed app icons. Optional contributor dependency: Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parents[1] / 'extension' / 'icons'
out.mkdir(parents=True, exist_ok=True)
for size in (16, 32, 48, 128):
    s = 8
    image = Image.new('RGBA', (size * s, size * s))
    d = ImageDraw.Draw(image)
    def box(points):
        return tuple(round(x * size * s / 128) for x in points)
    def line(points, color, thick):
        d.line([box(p) for p in points], fill=color, width=round(thick*size*s/128), joint='curve')
        for x,y in (points[0],points[-1]):
            d.ellipse(box((x-thick/2,y-thick/2,x+thick/2,y+thick/2)),fill=color)
    d.rounded_rectangle(box((3,3,125,125)), radius=round(28*size*s/128),fill='#322d52')
    d.rounded_rectangle(box((24,45,71,95)),radius=round(7*size*s/128),fill='#e8e2ff')
    d.rounded_rectangle(box((53,30,104,82)),radius=round(7*size*s/128),fill='#9d8bea',outline='#322d52',width=round(5*size*s/128))
    line([(65,66),(83,48),(91,48)],'#fffafa',5)
    line([(79,48),(91,48),(91,60)],'#fffafa',5)
    image.resize((size,size), Image.Resampling.LANCZOS).save(out / f'{size}.png', optimize=False)
