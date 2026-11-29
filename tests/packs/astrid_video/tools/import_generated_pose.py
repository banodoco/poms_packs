"""Normalise one generated pixel-art pose into a performer cell.

Image models draw "pixel art" at an arbitrary, slightly irregular pitch with
soft colours, so a regular-grid importer (import_mink_sheet.py) refuses it.
This importer area-downsamples the drawing to the approved art height, snaps
every pixel to the approved Mink palette, thresholds alpha, and seats the pose
in a 96x88 cell with the feet on the anchor (48, 80). It never redraws anatomy;
review the output at intended size before promoting it.

    python import_generated_pose.py generated.png --height 77 --out pose.png
"""
from pathlib import Path
import argparse, json, hashlib
import numpy as np
from PIL import Image

# Approved Mink palette (character guide / v31 sprites): ink outline, body orange,
# darker tail tip, cream underside, eye white.
PALETTE = {'ink': (6, 3, 1), 'orange': (250, 118, 44), 'tip': (209, 82, 31), 'cream': (246, 226, 206), 'white': (252, 250, 244)}


def snap(rgb, pal):
    d = ((rgb[..., None, :].astype(float) - pal[None, None, :, :]) ** 2).sum(-1)
    return pal[d.argmin(-1)].astype(np.uint8)


def normalise(src, height=77, anchor=(48, 80), cell=(96, 88), palette=PALETTE, alpha_cut=.5, width=None):
    """Fit by ``height`` (upright poses) or, when given, by ``width`` (long low poses: nose to tail tip)."""
    im = Image.open(src).convert('RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 128 else 0).getbbox())
    if width is not None:
        height = max(1, round(im.height * width / im.width))
    else:
        width = max(1, round(im.width * height / im.height))
    # Premultiplied area average so transparent surroundings do not darken edges.
    a = np.array(im).astype(float)
    prem = Image.fromarray(np.dstack([a[..., :3] * a[..., 3:] / 255, a[..., 3]]).astype(np.uint8), 'RGBA')
    small = np.array(prem.resize((width, height), Image.Resampling.BOX)).astype(float)
    alpha = small[..., 3] / 255
    rgb = small[..., :3] / np.maximum(alpha[..., None], 1e-6)
    pal = np.array(list(palette.values()), float)
    out = np.zeros((height, width, 4), np.uint8)
    out[..., :3] = snap(np.clip(rgb, 0, 255), pal)
    out[..., 3] = np.where(alpha >= alpha_cut, 255, 0)
    pose = Image.fromarray(out, 'RGBA')
    m = out[..., 3] > 0
    foot_cols = np.nonzero(m[-3:].any(0))[0]
    foot_mid = (foot_cols.min() + foot_cols.max()) / 2 if len(foot_cols) else width / 2
    x0 = round(anchor[0] - foot_mid)
    x0 = min(max(0, x0), cell[0] - width)
    y0 = anchor[1] - height
    assert y0 >= 0 and width <= cell[0], ('pose does not fit the cell', pose.size)
    c = Image.new('RGBA', cell, (0, 0, 0, 0))
    c.alpha_composite(pose, (x0, y0))
    counts = {k: int((out[m][:, :3] == np.array(v)).all(1).sum()) for k, v in palette.items()}
    return c, {'height': height, 'width': width, 'offset': [x0, y0], 'paletteCounts': counts}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('src'); p.add_argument('--height', type=int, default=77); p.add_argument('--width', type=int); p.add_argument('--out', required=True)
    a = p.parse_args()
    cell, meta = normalise(a.src, a.height, width=a.width)
    cell.save(a.out)
    meta.update(source=Path(a.src).name, sourceSha256=hashlib.sha256(Path(a.src).read_bytes()).hexdigest(),
                sha256=hashlib.sha256(Path(a.out).read_bytes()).hexdigest())
    print(json.dumps(meta))


if __name__ == '__main__':
    main()
