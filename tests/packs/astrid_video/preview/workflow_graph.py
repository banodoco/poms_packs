"""Render a real ComfyUI UI-format workflow (nodes with pos/size, links, groups)
as a ComfyUI-styled card for explainer footage.

The card is an honest miniature of the actual graph: node rectangles, title
bars, groups and typed link splines come from the JSON; nothing is invented.
Text is kept only where it can be read (the card title). Use it to show the
real scale of a workflow, not to imply it is running.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
CANVAS = (32, 32, 34)
NODE = (53, 53, 56)
TITLE = (38, 38, 41)
EDGE = (20, 20, 22)
LINK = {
    'IMAGE': (100, 181, 246), 'LATENT': (255, 156, 249), 'MODEL': (179, 157, 219), 'CONDITIONING': (255, 169, 49),
    'CLIP': (255, 213, 0), 'VAE': (255, 110, 110), 'AUDIO': (126, 214, 170), 'MASK': (129, 200, 132),
    'INT': (102, 187, 106), 'FLOAT': (174, 213, 129), 'STRING': (160, 160, 160), 'NOISE': (176, 176, 176),
}


def _rgb(value, default):
    if not isinstance(value, str) or not value.startswith('#') or len(value) not in (4, 7):
        return default
    if len(value) == 4:
        value = '#' + ''.join(c * 2 for c in value[1:])
    return tuple(int(value[i:i + 2], 16) for i in (1, 3, 5))


def load(path: Path) -> dict:
    data = json.loads(Path(path).read_text())
    if not isinstance(data.get('nodes'), list):
        raise ValueError(f'{path} is not a ComfyUI UI-format workflow')
    return data


def render_card(workflow: dict, size: tuple[int, int], title: str, supersample: int = 2) -> Image.Image:
    """Return an RGBA card of ``size`` showing the whole graph fitted inside a
    ComfyUI-like canvas with a tab-style header carrying ``title``."""
    W, H = size
    s = supersample
    w, h = W * s, H * s
    header = round(18 * s)
    card = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    radius = 7 * s
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius, fill=CANVAS + (255,), outline=(70, 70, 74, 255), width=s)
    d.rounded_rectangle((0, 0, w - 1, header + radius), radius, fill=(24, 24, 26, 255))
    d.rectangle((0, header, w - 1, header + radius), fill=CANVAS + (255,))
    d.line((0, header, w, header), fill=(70, 70, 74, 255), width=s)
    font = ImageFont.truetype(FONT, max(8, round(9.5 * s)))
    d.ellipse((7 * s, header / 2 - 3 * s, 13 * s, header / 2 + 3 * s), fill=(237, 107, 35, 255))
    text = title
    while d.textlength(text, font=font) > w - 26 * s and len(text) > 4:
        text = text[:-2]
    if text != title:
        text = text[:-1] + '…'
    d.text((19 * s, header / 2), text, font=font, fill=(205, 205, 205, 255), anchor='lm')
    # Fit the graph.
    nodes = [n for n in workflow['nodes'] if isinstance(n.get('pos'), (list, dict)) and n.get('size')]
    def pos(n):
        p = n['pos']; return (p['0'], p['1']) if isinstance(p, dict) else (p[0], p[1])
    def dim(n):
        z = n['size']; return (z['0'], z['1']) if isinstance(z, dict) else (z[0], z[1])
    boxes = [(pos(n)[0], pos(n)[1] - 26, pos(n)[0] + dim(n)[0], pos(n)[1] + dim(n)[1]) for n in nodes]
    for g in workflow.get('groups', []):
        b = g.get('bounding')
        if b:
            boxes.append((b[0], b[1], b[0] + b[2], b[1] + b[3]))
    if not boxes:
        return card.resize(size, Image.Resampling.LANCZOS)
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    pad = 8 * s
    area = (pad, header + pad, w - pad, h - pad)
    k = min((area[2] - area[0]) / (x1 - x0), (area[3] - area[1]) / (y1 - y0))
    ox = area[0] + ((area[2] - area[0]) - (x1 - x0) * k) / 2 - x0 * k
    oy = area[1] + ((area[3] - area[1]) - (y1 - y0) * k) / 2 - y0 * k
    T = lambda x, y: (ox + x * k, oy + y * k)
    # Canvas dots.
    step = max(6 * s, round(40 * k))
    for gx in range(int(area[0]), int(area[2]), step):
        for gy in range(int(area[1]), int(area[3]), step):
            d.point((gx, gy), fill=(48, 48, 51, 255))
    for g in workflow.get('groups', []):
        b = g.get('bounding')
        if not b:
            continue
        c = _rgb(g.get('color'), (90, 110, 140))
        layer = Image.new('RGBA', card.size, (0, 0, 0, 0))
        ImageDraw.Draw(layer).rectangle((*T(b[0], b[1]), *T(b[0] + b[2], b[1] + b[3])), fill=c + (70,), outline=c + (150,), width=s)
        card.alpha_composite(layer)
    d = ImageDraw.Draw(card)
    # Links: [id, origin_node, origin_slot, target_node, target_slot, type]
    by_id = {n['id']: n for n in nodes}
    for link in workflow.get('links', []):
        if isinstance(link, dict):
            link = [link.get('id'), link.get('origin_id'), link.get('origin_slot'), link.get('target_id'), link.get('target_slot'), link.get('type')]
        if len(link) < 6 or link[1] not in by_id or link[3] not in by_id:
            continue
        a, b = by_id[link[1]], by_id[link[3]]
        (ax, ay), (aw, _) = pos(a), dim(a)
        (bx, by), _ = pos(b), dim(b)
        p0 = T(ax + aw, ay + 14 + 20 * (link[2] or 0))
        p3 = T(bx, by + 14 + 20 * (link[4] or 0))
        dx = max(30 * s, abs(p3[0] - p0[0]) * .5)
        pts = []
        for i in range(17):
            t = i / 16
            u = 1 - t
            pts.append((u ** 3 * p0[0] + 3 * u * u * t * (p0[0] + dx) + 3 * u * t * t * (p3[0] - dx) + t ** 3 * p3[0],
                        u ** 3 * p0[1] + 3 * u * u * t * p0[1] + 3 * u * t * t * p3[1] + t ** 3 * p3[1]))
        d.line(pts, fill=LINK.get(str(link[5]), (150, 150, 150)) + (230,), width=max(1, round(1.2 * s)), joint='curve')
    for n in nodes:
        (x, y), (nw, nh) = pos(n), dim(n)
        if (n.get('flags') or {}).get('collapsed'):
            nh = 0
        a, b = T(x, y - 26), T(x + nw, y + nh)
        r = max(1, round(4 * k * s / s))
        body = _rgb(n.get('bgcolor'), NODE) if isinstance(n.get('bgcolor'), str) and n['bgcolor'].startswith('#') else NODE
        head = _rgb(n.get('color'), TITLE)
        alpha = 110 if n.get('mode') in (2, 4) else 255
        d.rounded_rectangle((*a, *b), r, fill=body + (alpha,), outline=EDGE + (alpha,), width=1)
        d.rectangle((a[0] + 1, a[1] + 1, b[0] - 1, min(b[1], a[1] + 26 * k)), fill=head + (alpha,))
    shadow = Image.new('RGBA', (w + 16 * s, h + 16 * s), (0, 0, 0, 0))
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius, fill=90)
    shadow.paste((0, 0, 0, 255), (8 * s, 11 * s), m)
    shadow = shadow.filter(ImageFilter.GaussianBlur(6 * s))
    shadow.alpha_composite(card, (8 * s, 8 * s))
    return shadow.resize(((w + 16 * s) // s, (h + 16 * s) // s), Image.Resampling.LANCZOS)


def node_count(workflow: dict) -> int:
    return len(workflow.get('nodes', []))
