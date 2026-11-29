"""Modern output keeps the App full-frame unless a pose authors a title."""
import json, os, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

encoder=Path(__file__).with_name('encode.py')
with tempfile.TemporaryDirectory(prefix='apd5-output-',dir='/tmp') as directory:
    for label,title in [('plain',''),('titled','A title')]:
        out=Path(directory)/label;(out/'frames').mkdir(parents=True)
        project={'id':label,'kind':'modern','canvas':{'width':320,'height':180},'deviceScaleFactor':2,'fps':24,'totalFrames':2,
                 'beats':[{'id':'pose-1','section':'','title':title,'detail':'','start':0,'end':2,'frames':2}]}
        receipt={'frames':2,'captureMode':'stepped','theme':'dark','records':[{'frame':i,'beat':'pose-1','camera':{'scale':1},'snapshot':{'objects':[{'id':'player.media','box':{'x':1,'y':2,'width':100,'height':50},'visible':True}]}} for i in range(2)]}
        (out/'compiled-project.json').write_text(json.dumps(project));(out/'receipt.json').write_text(json.dumps(receipt))
        for i in range(2):Image.new('RGB',(640,360),(10,90,180)).save(out/'frames'/f'{i:05d}.png')
        env=dict(os.environ);env.pop('ASTRID_DEMO_PENDING_RECEIPTS',None)
        subprocess.run([sys.executable,str(encoder),str(out)],check=True,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        assert (out/f'{label}.mp4').is_file() and (out/'intermediate.mkv').is_file() and (out/'storyboard.png').is_file()
        anchors=json.loads((out/'anchors.json').read_text());assert len(anchors['frames'])==2 and anchors['frames'][0]['anchors']['player.media']['x']==1
        output=json.loads((out/'receipt.json').read_text());assert output['outputs']['intermediate']=='intermediate.mkv'
        image=out/'decoded.png';subprocess.run(['ffmpeg','-v','error','-i',str(out/'intermediate.mkv'),'-frames:v','1',str(image)],check=True)
        pixel=Image.open(image).convert('RGB').getpixel((2,2))
        assert (pixel==(10,90,180)) if not title else (pixel!=(10,90,180)),(label,pixel)
        print(f'PASS: {label} full-frame output, lossless intermediate, storyboard and anchors')
