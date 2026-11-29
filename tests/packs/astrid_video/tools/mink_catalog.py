"""Validate the Mink pose catalog and render its visual index.

    python mink_catalog.py [--write]

Checks every entry's file exists and that sprite strips have exactly
frames x 96 px width at 88 px height. With --write, regenerates
astrid_video/review/mink-performer/CATALOG.md and catalog.png (one labelled
cell per pose: the representative frame on paper at 2x).
"""
from pathlib import Path
import argparse, json
from PIL import Image, ImageDraw, ImageFont

ROOT = next(p / 'astrid_video' for p in Path(__file__).resolve().parents if (p / 'astrid_video/review/mink-performer/catalog.json').is_file())
DIR = ROOT / 'review/mink-performer'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
COLOURS = {'native': (46, 125, 80), 'approved': (37, 36, 31), 'candidate': (237, 107, 35), 'historical': (150, 146, 138)}


def load():
    return json.loads((DIR / 'catalog.json').read_text())


def representative(entry, cell):
    strip = Image.open(ROOT / entry['file']).convert('RGBA')
    w, h = cell['width'], cell['height']
    assert strip.height == h and strip.width == entry['frames'] * w or 'frame' in entry, (entry['id'], strip.size)
    i = entry.get('frame', entry['frames'] - 1 if not entry.get('loop') else 0)
    return strip.crop((i * w, 0, (i + 1) * w, h))


def validate(cat):
    cell = cat['cell']
    ids = set()
    for e in cat['entries']:
        assert e['id'] not in ids, e['id']; ids.add(e['id'])
        assert e['status'] in cat['status'], e
        assert (ROOT / e['file']).is_file(), e['file']
        if e.get('kind') in (None,):
            strip = Image.open(ROOT / e['file'])
            assert strip.height == cell['height'], e['id']
            if 'frame' in e:
                assert strip.width % cell['width'] == 0 and e['frame'] < strip.width // cell['width'], e['id']
            else:
                assert strip.width == e['frames'] * cell['width'], (e['id'], strip.size)
    return len(cat['entries'])


def write(cat):
    cell = cat['cell']
    poses = [e for e in cat['entries'] if e.get('kind') is None and e['status'] != 'historical']
    cols = 6
    tw, th = 220, 230
    sheet = Image.new('RGB', (cols * tw, ((len(poses) + cols - 1) // cols) * th), (247, 244, 237))
    d = ImageDraw.Draw(sheet)
    f1, f2 = ImageFont.truetype(MONO, 13), ImageFont.truetype(MONO, 10)
    for i, e in enumerate(poses):
        x, y = (i % cols) * tw, (i // cols) * th
        im = representative(e, cell).resize((cell['width'] * 2, cell['height'] * 2), Image.Resampling.NEAREST)
        sheet.paste(im, (x + (tw - im.width) // 2, y + 8), im)
        d.text((x + 10, y + 188), e['id'], font=f1, fill=(37, 36, 31))
        d.text((x + 10, y + 206), e['status'], font=f2, fill=COLOURS[e['status']])
    sheet.save(DIR / 'catalog.png')
    lines = ['# Mink pose catalog', '', 'Generated from `catalog.json` by `tests/packs/astrid_video/tools/mink_catalog.py --write`; edit the JSON, not this file. Visual index: [catalog.png](catalog.png).', '',
             'Reuse first, then adapt, then generate (see the creating-mink-animations skill).', '',
             '| id | status | frames | facing | meaning | use | avoid |', '| --- | --- | --- | --- | --- | --- | --- |']
    for e in cat['entries']:
        lines.append(f"| `{e['id']}` | {e['status']} | {e.get('frames', '')} | {e.get('sourceFacing', '')} | {e.get('meaning', '')} | {e.get('use', '')} | {e.get('avoid', '')} |")
    lines += ['', 'Statuses: ' + '; '.join(f'**{k}** — {v}' for k, v in cat['status'].items()) + '.', '']
    (DIR / 'CATALOG.md').write_text('\n'.join(lines))


def main():
    p = argparse.ArgumentParser(description=__doc__); p.add_argument('--write', action='store_true'); a = p.parse_args()
    cat = load()
    n = validate(cat)
    if a.write:
        write(cat)
    print(f'PASS: Mink catalog, {n} entries validated against files and cell geometry.')


if __name__ == '__main__':
    main()
