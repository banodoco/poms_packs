"""Legacy stepped output preserves editorial placement in its sidecars."""
import json, os, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image
encoder=Path(__file__).with_name('encode.py')
with tempfile.TemporaryDirectory(prefix='apd5-legacy-output-') as tmp:
 out=Path(tmp);(out/'frames').mkdir()
 project={'id':'legacy','canvas':{'width':320,'height':180},'deviceScaleFactor':1,'fps':24,'totalFrames':2,'beats':[{'id':'one','index':0,'start':0,'end':2,'frames':2,'section':'section','title':'title','detail':'detail'}]}
 records=[{'frame':i,'beat':'one','sourceFrame':1+i,'camera':{'scale':1},'snapshot':{'objects':[{'id':'panel','visible':True,'box':{'x':40,'y':20,'width':80,'height':40}}]}} for i in range(2)]
 (out/'compiled-project.json').write_text(json.dumps(project));(out/'receipt.pending.json').write_text(json.dumps({'captureMode':'stepped','frames':2,'records':records}))
 for i in range(2):Image.new('RGB',(320,180),'blue').save(out/'frames'/f'{i:05}.png')
 subprocess.run([sys.executable,str(encoder),str(out)],env={**os.environ,'ASTRID_DEMO_PENDING_RECEIPTS':'1'},check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 for name in ('intermediate.mkv','storyboard.png','timing-summary.json','anchors.json','ffprobe.json'):assert (out/('.astrid-pending-'+name)).is_file() and not (out/name).exists()
 receipt=json.loads((out/'receipt.pending.json').read_text());assert set(receipt['outputs'])=={'intermediate','storyboard','timing','anchors'}
 anchors=json.loads((out/'.astrid-pending-anchors.json').read_text());assert (anchors['width'],anchors['height'],len(anchors['frames']))==(320,180,2)
 # The encoder scales 320x180 to 92x52, centered at (114,128).
 box=anchors['frames'][0]['anchors']['panel'];assert box=={'x':125.5,'y':128+20*52/180,'width':23,'height':40*52/180},box
 print('PASS: legacy sidecars, pending publication and final-raster anchor projection')
