"""Encode captured App frames and review artefacts using the shared preview helper."""
import json, os, sys, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out=Path(sys.argv[1])
root=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(root/'tests/packs/astrid_video/preview'))
from encode import encode_frames, write_receipt
p=json.loads((out/'compiled-project.json').read_text())
pending=os.environ.get('ASTRID_DEMO_PENDING_RECEIPTS') == '1'
receipt_path=out/('receipt.pending.json' if pending else 'receipt.json')
r=json.loads(receipt_path.read_text())
assert r['frames']==p['totalFrames'] and len(r['records'])==p['totalFrames']
assert [x['frame'] for x in r['records']]==list(range(p['totalFrames']))
modern=p.get('kind')=='modern'
extension='png' if modern else 'jpg'
assert len(list((out/'frames').glob('*.'+extension)))==p['totalFrames']
w,h=p['canvas']['width'],p['canvas']['height']
stepped=r.get('captureMode') == 'stepped'
W,H=(w,h) if stepped else (1920,1080)
max_scale=max(record['camera']['scale'] for record in r['records'])
fit=min(1,W/(w*max_scale),(H-128)/(h*max_scale))
movie=out/('.astrid-pending.mp4' if pending else p.get('outputFile',f"{p['id']}.mp4"))
intermediate=out/'intermediate.mkv' if modern else None

def editorial_font(size, serif=False):
    name='DejaVuSerif.ttf' if serif else 'DejaVuSans.ttf'
    try:
        return ImageFont.truetype(name, size)
    except OSError:
        return ImageFont.load_default(size=size)

title=editorial_font(35);small=editorial_font(17)
if modern:
    style_path=(root/'astrid_video/shared/style.ts').as_uri()
    # Dynamic import keeps the shared palette as the single source of colors.
    script="const {resolveStyle}=await import(process.argv[1]);console.log(JSON.stringify(resolveStyle({theme:process.argv[2]})))"
    palette=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',script,style_path,'day' if r.get('theme')=='light' else 'night'],text=True))
    title=editorial_font(max(12,round(h*.038)),True)

story=[]
beats={beat['id']:beat for beat in p['beats']}
def images():
    for record in r['records']:
        n=record['frame'];beat=beats[record['beat']]
        with Image.open(out/'frames'/f'{n:05d}.{extension}') as captured:
            im=captured.convert('RGB')
        if stepped:
            density=p['deviceScaleFactor']
            assert isinstance(density,(int,float)) and density>0
            assert im.size==(round(w*density),round(h*density))
        else:
            assert im.size==(w,h)
        if modern:
            frame=im.resize((W,H),Image.Resampling.LANCZOS)
            if beat.get('title'):
                d=ImageDraw.Draw(frame)
                band=max(50,round(h*.075))
                d.rectangle((0,0,W,band),fill=palette['background'])
                d.text((round(w*.035),band//2),beat['title'],font=title,fill=palette['foreground'],anchor='lm')
        else:
            frame=Image.new('RGB',(W,H),'#101113');d=ImageDraw.Draw(frame)
            d.text((160,22),beat['section'],font=small,fill='#a6a9af')
            d.text((160,49),beat['title'],font=title,fill='#f3f4f6')
            d.text((160,99),beat['detail'],font=small,fill='#a6a9af')
            scale=record['camera']['scale']*fit;nw,nh=round(w*scale),round(h*scale)
            assert nw<=W and nh<=H-128
            x=(W-nw)//2;y=128+(H-128-nh)//2
            frame.paste(im.resize((nw,nh),Image.Resampling.LANCZOS),(x,y))
        if modern and n==beat['start']+beat['frames']//2:
            thumb=frame.copy();thumb.thumbnail((400,225),Image.Resampling.LANCZOS);story.append((beat['id'],n,thumb))
        yield frame

encode_frames(images(),movie,W,H,p['fps'],intermediate=intermediate)
probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=codec_name,nb_read_frames,width,height,r_frame_rate,duration','-of','json',str(movie)]))
stream=probe['streams'][0]
assert int(stream['nb_read_frames'])==p['totalFrames']
assert stream['r_frame_rate']==f"{p['fps']}/1"
assert (stream['width'],stream['height'])==(W,H)
(out/'ffprobe.json').write_text(json.dumps(probe,indent=2)+'\n')
if modern:
    columns=3; rows=(len(story)+columns-1)//columns
    sheet=Image.new('RGB',(columns*400,max(1,rows)*250),'#101113');draw=ImageDraw.Draw(sheet)
    for index,(name,frame,thumb) in enumerate(story):
        x=(index%columns)*400;y=(index//columns)*250;sheet.paste(thumb,(x,y));draw.text((x+8,y+228),f'{name} / frame {frame}',font=small,fill='#f3f4f6')
    sheet.save(out/'storyboard.png')
    summary={'fps':p['fps'],'frames':p['totalFrames'],'durationSeconds':p['totalFrames']/p['fps'],'beats':[{'id':b['id'],'startFrame':b['start'],'endFrame':b['end'],'title':b.get('title','')} for b in p['beats']]}
    (out/'timing-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    anchors={'width':w,'height':h,'fps':p['fps'],'frames':[{'frame':record['frame'],'anchors':{obj['id']:obj['box'] for obj in record['snapshot']['objects'] if obj['visible']}} for record in r['records']]}
    (out/'anchors.json').write_text(json.dumps(anchors,indent=2)+'\n')
    r['outputs']={'intermediate':'intermediate.mkv','storyboard':'storyboard.png','timing':'timing-summary.json','anchors':'anchors.json'}
    r.setdefault('captureLimits',[]).append('Launcher move into the packaged payload is unverified and deferred pending a configured native verification host.')
    write_receipt(receipt_path,r)
