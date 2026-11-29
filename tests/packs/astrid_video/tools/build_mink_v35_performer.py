"""Build the v35 Mink emotion poses and pictogram accents (review candidates).

Poses: startle, panic, thinking. Generated with Codex image generation from the
approved sprite and character guide (prompts and original bytes in
astrid_video/review/mink-performer/v35/source-art/), then normalised by
import_generated_pose.py to the approved height (77 art px, like present-idle),
palette and foot anchor. Pictograms ("!", sweat drop, thought trail) are small
accent sprites placed relative to each pose's head landmark.

    python build_mink_v35_performer.py astrid_video/review/mink-performer/v35
"""
from pathlib import Path
import hashlib, json, sys
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from import_generated_pose import normalise, PALETTE

# pose: fit (upright poses by height; long low poses by nose-to-tail width), source-art/<pose>-generated.png
POSES = {'startle': {'width': 80}, 'panic': {'width': 84}, 'thinking': {'height': 77}}
INK = PALETTE['ink'] + (255,)
WHITE = PALETTE['white'] + (255,)
SWEAT = (140, 205, 245, 255)
ALERT = (237, 107, 35, 255)

PICTOGRAMS = {
    # name: (rows, centre offset from the head landmark in source px, for the left-facing source)
    'alert': (['#####', '#AAA#', '#AAA#', '#AAA#', '#AAA#', '#AAA#', '#####', '.....', '#####', '#AAA#', '#####'], (8, -24)),
    'sweat': (['..#..', '.#S#.', '#SSS#', '#SWS#', '#SSS#', '.###.'], (4, -13)),
    'think1': (['.##.', '#WW#', '#WW#', '.##.'], (-12, -11)),
    'think2': (['.###.', '#WWW#', '#WWW#', '#WWW#', '.###.'], (-20, -19)),
    'think3': (['..####..', '.#WWWW#.', '#WWWWWW#', '#WWWWWW#', '#WWWWWW#', '.#WWWW#.', '..####..'], (-30, -30)),
}


def pictogram(rows):
    h, w = len(rows), max(map(len, rows))
    a = np.zeros((h, w, 4), np.uint8)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            a[y, x] = {'#': INK, 'A': ALERT, 'S': SWEAT, 'W': WHITE}.get(ch, (0, 0, 0, 0))
    return Image.fromarray(a, 'RGBA')


# Eye positions measured on the normalised cells (6x zoom with a 10 px grid). Generated
# eyes are tiny ink clusters next to outline pixels, so they are recorded, not detected.
EYES = {'startle': [22, 50], 'panic': [14, 73], 'thinking': [52, 10]}


def head_landmark(name):
    """Head centre for accents: a little behind and above the eye of the left-facing pose."""
    ex, ey = EYES[name]
    return [ex + 4, ey - 1]


def main(out):
    out = Path(out)
    src = out / 'source-art'
    cells, record = [], {'cell': {'width': 96, 'height': 88, 'anchorX': 48, 'anchorY': 80}, 'sourceFacing': 'left',
                         'source': 'Codex image generation from the approved v31 sprite and character guide; normalised by import_generated_pose.py',
                         'sprites': {}, 'headLandmark': {}, 'pictograms': {}}
    for name, fit in POSES.items():
        cell, meta = normalise(src / f'{name}-generated.png', fit.get('height', 77), width=fit.get('width'))
        cells.append(cell)
        record['headLandmark'][name] = head_landmark(name)
        record['sprites'][name] = {'frames': 1, 'normalisation': meta,
                                   'eye': EYES[name], 'sourceSha256': hashlib.sha256((src / f'{name}-generated.png').read_bytes()).hexdigest()}
    strip = Image.new('RGBA', (96 * len(cells), 88), (0, 0, 0, 0))
    for i, c in enumerate(cells):
        strip.alpha_composite(c, (96 * i, 0))
    strip.save(out / 'poses.png')
    record['strip'] = {'file': 'poses.png', 'order': list(POSES), 'sha256': hashlib.sha256((out / 'poses.png').read_bytes()).hexdigest()}
    for name, (rows, offset) in PICTOGRAMS.items():
        p = out / f'pictogram-{name}.png'
        pictogram(rows).save(p)
        record['pictograms'][name] = {'offsetFromHead': offset, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
    (out / 'registry.json').write_text(json.dumps(record, indent=2) + '\n')
    print('wrote', out, record['headLandmark'])


if __name__ == '__main__':
    main(sys.argv[1])
