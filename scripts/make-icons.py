#!/usr/bin/env python3
"""
Builds every Thronebound icon from the official emblem, assets/emblem-source.png.
The emblem itself is only cropped and scaled (proportions unchanged). It is set on a solid black tile; at 48 px and below the
iron is lightened so it stays visible.

  python3 scripts/make-icons.py      (needs Pillow)
"""
from PIL import Image, ImageDraw
import io, os, struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 1024

def emblem():
    im = Image.open(os.path.join(ROOT, 'assets/emblem-source.png')).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 0 if v < 16 else v)  # drop invisible speckles outside the emblem
    im.putalpha(a)
    return im.crop(a.getbbox())

def tile(fill, lift=False):
    """The emblem, unaltered, on a solid black rounded square. fill = fraction of the width it takes."""
    pad, rad = int(S * 0.02), int(S * 0.2)
    base = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(base).rounded_rectangle([pad, pad, S - pad, S - pad], radius=rad, fill=(0, 0, 0, 255))
    e = emblem()
    w = int(S * fill)
    h = round(e.height * w / e.width)
    e = e.resize((w, h), Image.LANCZOS)
    if lift:  # tiny sizes only: lighten the iron so the shape reads on black; the outline is untouched
        alpha = e.getchannel('A')
        e = e.convert('RGB').point(lambda v: min(255, int(v * 1.9 + 62)))
        e.putalpha(alpha)
    base.alpha_composite(e, ((S - w) // 2, (S - h) // 2))
    return base

def write_ico(path, images):
    blobs = []
    for im in images:
        b = io.BytesIO()
        im.save(b, format='PNG', optimize=True)
        blobs.append((im.size[0], b.getvalue()))
    offset = 6 + 16 * len(blobs)
    entries, data = b'', b''
    for size, blob in blobs:
        entries += struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
        data += blob
    with open(path, 'wb') as f:
        f.write(struct.pack('<HHH', 0, 1, len(blobs)) + entries + data)

if __name__ == '__main__':
    large, small = tile(0.80), tile(0.92, lift=True)
    pick = lambda n: (large if n > 48 else small).resize((n, n), Image.LANCZOS)
    out = lambda p: os.path.join(ROOT, p)
    large.save(out('build/icon.png'), optimize=True)
    small.resize((128, 128), Image.LANCZOS).save(out('resources/brand.png'), optimize=True)  # shown at 36 px
    write_ico(out('build/icon.ico'), [pick(n) for n in (16, 24, 32, 48, 64, 128, 256)])
    for name, n in (('tray.png', 16), ('tray@1.5x.png', 24), ('tray@2x.png', 32), ('tray@3x.png', 48)):
        pick(n).save(out('resources/' + name), optimize=True)
    print('icons written')
