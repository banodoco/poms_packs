"""Offline raster adapter for shared scene graph and cross-engine handoff plans.
No project geometry or motion is calculated here. Not a native export."""
from pathlib import Path
import json, subprocess as sp, sys, math
import cv2
from PIL import Image, ImageDraw, ImageFont
P=Path(__file__).resolve().parent

def plan(action,**kw):
 return [json.loads(l) for l in sp.check_output(['node',str(P/'scene-author.cjs')],input=json.dumps(dict(action=action,**kw)),text=True).splitlines()]
def rect(b):return tuple(round(b[k]) for k in ('x','y','width','height'))
def crop(im,b):
 x,y,w,h=rect(b);return im.crop((x,y,x+w,y+h))
def paste(im,s,b,opacity=1):
 x,y,w,h=rect(b);s=s.resize((max(1,w),max(1,h)),Image.Resampling.LANCZOS).convert('RGBA');s.putalpha(s.getchannel('A').point(lambda a:round(a*opacity)));im.paste(s,(x,y),s)
def encode(frames,path,w,h,fps):
 p=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r',str(fps),'-i','-','-an','-c:v','libx264','-crf','18','-preset','fast','-threads','2','-pix_fmt','yuv420p',str(path)],stdin=sp.PIPE)
 try:
  for im in frames:p.stdin.write(im.convert('RGB').tobytes())
 finally:p.stdin.close()
 assert p.wait()==0

def draw_graph(g,f,assets):
 im=Image.new('RGB',(g['width'],g['height']),g['background']);d=ImageDraw.Draw(im)
 # Containers are painted in graph depth order; each child retains its own identity.
 for n in f['nodes']:
  x,y,w,h=rect(n['box']);kind=n['kind'];op=n.get('opacity',1)
  if not op:continue
  if kind in ('container','shape'):
   if n.get('fill') or n.get('stroke'):
    d.rectangle((x,y,x+w-1,y+h-1),fill=n.get('fill'),outline=n.get('stroke'),width=1)
  elif kind=='image':
   a=Image.open(assets/(n['asset']+'.png')).convert('RGBA');a.thumbnail((w,h),Image.Resampling.NEAREST);paste(im,a,dict(x=x+(w-a.width)/2,y=y+(h-a.height)/2,width=a.width,height=a.height),op)
  elif kind=='text':
   s=max(8,round(h*n.get('fontSize',.5)));fontpath='/usr/share/fonts/truetype/dejavu/'+{'sans':'DejaVuSans.ttf','serif':'DejaVuSerif.ttf','mono':'DejaVuSansMono.ttf'}[n.get('font','sans')];font=ImageFont.truetype(fontpath,s);text=n.get('text','')
   while s>8 and d.textlength(text,font=font)>w:s-=1;font=ImageFont.truetype(fontpath,s)
   align=n.get('align','left');xx={'left':x,'center':x+w/2,'right':x+w}[align];d.text((xx,y+h/2),text,font=font,fill=n.get('fill','#25241F'),anchor={'left':'lm','center':'mm','right':'rm'}[align])
 for l in f['links']:
  pts=[(p['x'],p['y']) for p in l['points']];color=l['color'];d.line(pts,fill=color,width=2,joint='curve');(ax,ay),(x,y)=pts[-2:];length=math.hypot(x-ax,y-ay)
  if length>0:
   ux,uy=(x-ax)/length,(y-ay)/length;d.polygon([(x,y),(x-5*ux+3*uy,y-5*uy-3*ux),(x-5*ux-3*uy,y-5*uy+3*ux)],fill=color)
 return im

def video_frame(path,frame):
 cap=cv2.VideoCapture(str(path));cap.set(cv2.CAP_PROP_POS_FRAMES,frame);ok,a=cap.read();cap.release();assert ok,(path,frame);return Image.fromarray(cv2.cvtColor(a,cv2.COLOR_BGR2RGB))
def render_handoff(h,source,target,source_chrome,target_chrome,output):
 # Source and target skins are crops of actual engine-rendered endpoints;
 # the model owns identity, binding, frame, geometry and every arrival.
 a={o['id']:o for o in h['source']['objects']};b={o['id']:o for o in h['target']['objects']};skins={t['id']:(crop(source,a[t['id']]['box']),crop(target,b[t['id']]['box'])) for t in h['objects']};new={id:crop(target,b[id]['box']) for id in h['enter']};frames=plan('handoff',handoff=h);w,hg=h['source']['width'],h['source']['height']
 def images():
  for f in frames:
   if f['frame']==0:yield source;continue
   if f['frame']==h['frames']-1:yield target;continue
   im=Image.blend(source_chrome,target_chrome,f['chrome']);
   for o in f['objects']:
    x,y,bw,bh=rect(o['box']);a1,b1=skins[o['id']];a1=a1.resize((bw,bh),Image.Resampling.LANCZOS);b1=b1.resize((bw,bh),Image.Resampling.LANCZOS);paste(im,Image.blend(a1,b1,o['appearance']),o['box'])
   for o in f['enter']:paste(im,new[o['id']],o['box'],o['opacity'])
   yield im
 encode(images(),output,w,hg,h['source']['fps'])

if __name__=='__main__':
 spec=json.loads(Path(sys.argv[1]).read_text());g=spec['graph'];assets=Path(sys.argv[3]);encode((draw_graph(g,f,assets) for f in plan('graph',graph=g)),Path(sys.argv[2]),g['width'],g['height'],g['fps'])
