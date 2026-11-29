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

with tempfile.TemporaryDirectory(prefix='apd5-sizing-',dir='/tmp') as directory:
    for width,height,density in [(321,181,1),(322,182,1.25)]:
        import math
        out=Path(directory)/f'{width}x{height}';(out/'frames').mkdir(parents=True)
        project={'id':'sizing','kind':'modern','canvas':{'width':width,'height':height},'deviceScaleFactor':density,'fps':24,'totalFrames':1,
                 'beats':[{'id':'one','section':'','title':'','detail':'','start':0,'end':1,'frames':1}]}
        receipt={'frames':1,'captureMode':'stepped','records':[{'frame':0,'beat':'one','camera':{'scale':1},'snapshot':{'objects':[]}}]}
        (out/'compiled-project.json').write_text(json.dumps(project));(out/'receipt.json').write_text(json.dumps(receipt))
        Image.new('RGB',(math.floor(width*density+.5),math.floor(height*density+.5)),'blue').save(out/'frames'/'00000.png')
        subprocess.run([sys.executable,str(encoder),str(out)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        stream=json.loads((out/'ffprobe.json').read_text())['streams'][0];assert (stream['width'],stream['height'])==(width,height)
        print(f'PASS: {width}x{height} at density {density} preserves exact output dimensions')

with tempfile.TemporaryDirectory(prefix='apd5-delayed-title-',dir='/tmp') as directory:
    out=Path(directory);(out/'frames').mkdir()
    project={'id':'delayed','kind':'modern','canvas':{'width':320,'height':180},'deviceScaleFactor':1,'fps':24,'totalFrames':2,
             'poseScript':{'poses':[{'name':'Later pose','start':1,'at':1}],'accents':[{'effect':'spotlight','target':'panel','start':1,'end':2}]},'beats':[{'id':'one','index':0,'section':'','title':'Later','detail':'','start':0,'end':2,'frames':2}]}
    receipt={'frames':2,'captureMode':'stepped','records':[{'frame':i,'beat':'one','camera':{'scale':1},'snapshot':{'objects':[]}} for i in range(2)]}
    (out/'compiled-project.json').write_text(json.dumps(project));(out/'receipt.json').write_text(json.dumps(receipt))
    for i in range(2):Image.new('RGB',(320,180),(10,90,180)).save(out/'frames'/f'{i:05d}.png')
    subprocess.run([sys.executable,str(encoder),str(out)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for frame in (0,1):
        image=out/f'decoded-{frame}.png'
        subprocess.run(['ffmpeg','-v','error','-i',str(out/'intermediate.mkv'),'-vf',f'select=eq(n\\,{frame})','-frames:v','1',str(image)],check=True)
        pixel=Image.open(image).convert('RGB').getpixel((2,2))
        assert (pixel==(10,90,180)) if frame==0 else (pixel!=(10,90,180)),(frame,pixel)
    summary=json.loads((out/'timing-summary.json').read_text());assert summary['beats'][0]['cueStartFrame']==1;assert summary['poses'][0]['arrivalFrame']==1;assert summary['accents'][0]['target']=='panel'
    print('PASS: first title remains absent until its pose begins')

with tempfile.TemporaryDirectory(prefix='apd5-pending-',dir='/tmp') as directory:
    out=Path(directory);(out/'frames').mkdir()
    project={'id':'pending','kind':'modern','canvas':{'width':320,'height':180},'deviceScaleFactor':1,'fps':24,'totalFrames':1,
             'beats':[{'id':'one','section':'','title':'','detail':'','start':0,'end':1,'frames':1}]}
    receipt={'frames':1,'captureMode':'stepped','records':[{'frame':0,'beat':'one','camera':{'scale':1},'snapshot':{'objects':[]}}]}
    (out/'compiled-project.json').write_text(json.dumps(project));(out/'receipt.pending.json').write_text(json.dumps(receipt))
    Image.new('RGB',(320,180),'blue').save(out/'frames'/'00000.png')
    subprocess.run([sys.executable,str(encoder),str(out)],check=True,env={**os.environ,'ASTRID_DEMO_PENDING_RECEIPTS':'1'},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for name in ['intermediate.mkv','storyboard.png','timing-summary.json','anchors.json','ffprobe.json']:
        assert (out/('.astrid-pending-'+name)).exists() and not (out/name).exists(),name
    assert (out/'.astrid-pending.mp4').exists() and not (out/'pending.mp4').exists()
    print('PASS: pending mode keeps all output artifacts unpublished')
