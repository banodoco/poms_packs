"""Editorial wrapper around captured native frames. No application chrome is drawn."""
import json, os, sys, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
out=Path(sys.argv[1])
p=json.loads((out/'compiled-project.json').read_text())
pending=os.environ.get('ASTRID_DEMO_PENDING_RECEIPTS') == '1'
r=json.loads((out/('receipt.pending.json' if pending else 'receipt.json')).read_text())
assert r['frames']==p['totalFrames'] and len(r['records'])==p['totalFrames']
assert [x['frame'] for x in r['records']]==list(range(p['totalFrames']))
assert len(list((out/'frames').glob('*.jpg')))==p['totalFrames']
w,h=p['canvas']['width'],p['canvas']['height']
stepped=r.get('captureMode') == 'stepped'
W,H=(w,h) if stepped else (1920,1080)
max_scale=max(record['camera']['scale'] for record in r['records'])
fit=min(1,W/(w*max_scale),(H-128)/(h*max_scale))
movie=out/('.astrid-pending.mp4' if pending else p.get('outputFile',f"{p['id']}.mp4"))
def editorial_font(size):
    try:
        return ImageFont.truetype('DejaVuSans.ttf', size)
    except OSError:
        return ImageFont.load_default(size=size)

title=editorial_font(35);small=editorial_font(17)
cmd=['ffmpeg','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(p['fps']),'-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-movflags','+faststart',str(movie)]
proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
for record in r['records']:
    n=record['frame']; beat=next(b for b in p['beats'] if b['id']==record['beat'])
    im=Image.open(out/'frames'/f'{n:05d}.jpg').convert('RGB')
    if stepped:
        density=p['deviceScaleFactor']
        assert isinstance(density,(int,float)) and density>0
        assert im.size==(round(w*density),round(h*density))
    else:
        assert im.size==(w,h)
    frame=Image.new('RGB',(W,H),'#101113');d=ImageDraw.Draw(frame)
    d.text((160,22),beat['section'],font=small,fill='#a6a9af')
    d.text((160,49),beat['title'],font=title,fill='#f3f4f6')
    d.text((160,99),beat['detail'],font=small,fill='#a6a9af')
    # Entire captured UI remains visible; gentle bounded camera movement only outside its chrome.
    scale=record['camera']['scale']*fit;nw,nh=round(w*scale),round(h*scale)
    assert nw<=W and nh<=H-128
    x=(W-nw)//2;y=128+(H-128-nh)//2
    frame.paste(im.resize((nw,nh),Image.Resampling.LANCZOS),(x,y))
    proc.stdin.write(frame.tobytes())
proc.stdin.close()
if proc.wait()!=0:raise RuntimeError('FFmpeg failed')
probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=codec_name,nb_read_frames,width,height,r_frame_rate,duration','-of','json',str(movie)]))
stream=probe['streams'][0]
assert int(stream['nb_read_frames'])==p['totalFrames']
assert stream['r_frame_rate']==f"{p['fps']}/1"
assert (stream['width'],stream['height'])==(W,H)
(out/'ffprobe.json').write_text(json.dumps(probe,indent=2))
