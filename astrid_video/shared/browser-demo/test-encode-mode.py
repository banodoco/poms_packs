"""Exercise encoder mode selection with an authored density in both paths."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from PIL import Image

encoder = Path(__file__).with_name('encode.py')
with tempfile.TemporaryDirectory(prefix='apd2-encode-', dir='/tmp') as tmp:
    for mode, density, output in [('legacy', 1, (1920, 1080)), ('old-receipt', 1, (1920, 1080)), ('stepped', 2, (320, 180))]:
        out = Path(tmp) / mode
        (out / 'frames').mkdir(parents=True)
        project = {'id':'mode-test', 'canvas':{'width':320,'height':180}, 'deviceScaleFactor':2,
                   'fps':24, 'totalFrames':1, 'beats':[{'id':'one','section':'','title':'','detail':''}]}
        receipt = {'frames':1, 'records':[{'frame':0,'beat':'one','camera':{'scale':1}}]}
        if mode != 'old-receipt': receipt['captureMode'] = mode
        (out/'compiled-project.json').write_text(json.dumps(project))
        (out/'receipt.json').write_text(json.dumps(receipt))
        Image.new('RGB',(320*density,180*density),'blue').save(out/'frames'/'00000.jpg')
        env = dict(os.environ); env.pop('ASTRID_DEMO_PENDING_RECEIPTS', None)
        subprocess.run([sys.executable, str(encoder), str(out)], check=True, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        stream=json.loads((out/'ffprobe.json').read_text())['streams'][0]
        assert (stream['width'],stream['height']) == output, (mode,stream)
        print(f'PASS: {mode} explicit deviceScaleFactor encodes {output[0]}x{output[1]}')
