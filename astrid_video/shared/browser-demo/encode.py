"""Encode captured App frames and review artefacts using the shared preview helper."""
import json, os, sys, subprocess, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out=Path(sys.argv[1])
root=Path(__file__).resolve().parents[3]
# The shared preview helper lives beside the pack in the repository (tests/packs/astrid_video/preview).
# Load it by path so the pack does not appear to import an undeclared package named `encode`.
import importlib.util
_spec=importlib.util.spec_from_file_location('astrid_video_preview_encode', root/'tests/packs/astrid_video/preview/encode.py')
_helper=importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_helper)
encode_frames, resolve_font_path, write_receipt = _helper.encode_frames, _helper.resolve_font_path, _helper.write_receipt
p=json.loads((out/'compiled-project.json').read_text())
pending=os.environ.get('ASTRID_DEMO_PENDING_RECEIPTS') == '1'
receipt_path=out/('receipt.pending.json' if pending else 'receipt.json')
r=json.loads(receipt_path.read_text())
assert r['frames']==p['totalFrames'] and len(r['records'])==p['totalFrames']
assert [x['frame'] for x in r['records']]==list(range(p['totalFrames']))
modern=p.get('kind')=='modern'
extension='png' if (modern or (out/'frames/00000.png').exists()) else 'jpg'
assert len(list((out/'frames').glob('*.'+extension)))==p['totalFrames']
w,h=p['canvas']['width'],p['canvas']['height']
stepped=r.get('captureMode') == 'stepped'
W,H=(w,h) if stepped else (1920,1080)
max_scale=max(record['camera']['scale'] for record in r['records'])
fit=min(1,W/(w*max_scale),(H-128)/(h*max_scale))
movie=out/('.astrid-pending.mp4' if pending else p.get('outputFile',f"{p['id']}.mp4"))
def artifact(name):
    return out/('.astrid-pending-'+name if pending else name)
sidecars=modern or stepped
intermediate=artifact('intermediate.mkv') if sidecars else None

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
    script="const {resolveStyle,FONTS}=await import(process.argv[1]);console.log(JSON.stringify({palette:resolveStyle({theme:process.argv[2]}),fonts:FONTS}))"
    style=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',script,style_path,'day' if r.get('theme')=='light' else 'night'],text=True))
    palette=style['palette']
    title=ImageFont.truetype(resolve_font_path(style['fonts']['editorial']),max(12,round(h*.038)))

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
            assert im.size==(math.floor(w*density+.5),math.floor(h*density+.5))
        else:
            assert im.size==(w,h)
        if modern:
            frame=im.resize((W,H),Image.Resampling.LANCZOS)
            poses=p.get('poseScript',{}).get('poses',[])
            cue_start=poses[beat.get('index',0)]['start'] if poses else beat['start']
            if beat.get('title') and n>=cue_start:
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
        if sidecars:
            pose=(p.get('poseScript',{}).get('poses',[]) or [None]*len(p['beats']))[beat.get('index',0)]
            representative=pose['at'] if pose else beat.get('start',0)+beat.get('frames',p['totalFrames'])//2
            if n==representative:
                thumb=frame.copy();thumb.thumbnail((400,225),Image.Resampling.LANCZOS);story.append((pose['name'] if pose else beat['id'],n,thumb))
        yield frame

encode_frames(images(),movie,W,H,p['fps'],intermediate=intermediate)
probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=codec_name,nb_read_frames,width,height,r_frame_rate,duration','-of','json',str(movie)]))
stream=probe['streams'][0]
assert int(stream['nb_read_frames'])==p['totalFrames']
assert stream['r_frame_rate']==f"{p['fps']}/1"
assert (stream['width'],stream['height'])==(W,H)
artifact('ffprobe.json').write_text(json.dumps(probe,indent=2)+'\n')
if sidecars:
    columns=3; rows=(len(story)+columns-1)//columns
    sheet=Image.new('RGB',(columns*400,max(1,rows)*250),'#101113');draw=ImageDraw.Draw(sheet)
    for index,(name,frame,thumb) in enumerate(story):
        x=(index%columns)*400;y=(index//columns)*250;sheet.paste(thumb,(x,y));draw.text((x+8,y+228),f'{name} / frame {frame}',font=small,fill='#f3f4f6')
    sheet.save(artifact('storyboard.png'))
    pose_script=p.get('poseScript',{})
    summary={'fps':p['fps'],'frames':p['totalFrames'],'durationSeconds':p['totalFrames']/p['fps'],
             'poses':[{'name':pose['name'],'startFrame':pose['start'],'arrivalFrame':pose['at'],'startSeconds':pose['start']/p['fps'],'arrivalSeconds':pose['at']/p['fps']} for pose in pose_script.get('poses',[])],
             'accents':[{'effect':accent['effect'],'target':accent['target'],'startFrame':accent['start'],'endFrame':accent['end'],'startSeconds':accent['start']/p['fps'],'endSeconds':accent['end']/p['fps']} for accent in pose_script.get('accents',[])],
             'beats':[{'id':b['id'],'startFrame':b.get('start',0),'endFrame':b.get('end',p['totalFrames']),'cueStartFrame':pose_script['poses'][b['index']]['start'] if pose_script.get('poses') else b.get('start',0),'title':b.get('title','')} for b in p['beats']]}
    artifact('timing-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    def output_anchors(record):
        objects=record.get('snapshot',{}).get('objects',[])
        if modern:return {obj['id']:obj['box'] for obj in objects if obj['visible']}
        scale=record['camera']['scale']*fit;nw,nh=round(w*scale),round(h*scale)
        x=(W-nw)//2;y=128+(H-128-nh)//2
        return {obj['id']:{'x':x+obj['box']['x']*nw/w,'y':y+obj['box']['y']*nh/h,'width':obj['box']['width']*nw/w,'height':obj['box']['height']*nh/h} for obj in objects if obj['visible']}
    anchors={'width':W,'height':H,'fps':p['fps'],'frames':[{'frame':record['frame'],'anchors':output_anchors(record)} for record in r['records']]}
    artifact('anchors.json').write_text(json.dumps(anchors,indent=2)+'\n')
    r['outputs']={'intermediate':'intermediate.mkv','storyboard':'storyboard.png','timing':'timing-summary.json','anchors':'anchors.json'}
    r.setdefault('captureLimits',[]).append('Launcher move into the packaged payload is unverified and deferred pending a configured native verification host.')
    write_receipt(receipt_path,r)
