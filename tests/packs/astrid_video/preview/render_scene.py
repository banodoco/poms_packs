"""Offline raster adapter for shared scene graph and cross-engine handoff plans.
No project geometry or motion is calculated here. Not a native export."""
from pathlib import Path
import json, subprocess as sp, sys, math
import cv2
import quadtree_drift as drift
from PIL import Image, ImageDraw, ImageFont
P=Path(__file__).resolve().parent

def plan(action,**kw):
 return [json.loads(l) for l in sp.check_output(['node',str(P/'scene-author.cjs')],input=json.dumps(dict(action=action,**kw)),text=True).splitlines()]
def rect(b):return tuple(round(b[k]) for k in ('x','y','width','height'))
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

# Domain surfaces paint their own independently resolved objects. There is one
# handoff evaluator and one compositor; no captured screenshots or crop masks.
class Surface:
 def __init__(self,description,assets,width,height,fps,material=None):
  self.material=material
  self.d=description;self.assets=assets;self.w=width;self.h=height;self.fps=fps
  self.kind=description['kind'];self.f=description['frame']
  self.layers={x['id']:x for x in (self.f['blocks'] if self.kind=='timeline' else self.f['layers'])}
 def configure(self):
  if self.kind=='timeline':
   import render_timeline as tl
   tl.A=self.assets;tl.configure(self.d['layout'],self.fps);return tl
  import render_composition as comp
  # Each surface shares the same media root and canvas. Keep its caches alive.
  if (comp.w,comp.h,comp.fps,comp.AS)!=(self.w,self.h,self.fps,self.assets.resolve()):comp.configure(self.w,self.h,self.fps,self.assets)
  return comp
 def canvas(self,exclude=()):
  renderer=self.configure()
  if self.kind=='timeline':return renderer.draw(self.f,[x for x in self.d['visibleIds'] if x not in exclude],self.material)
  return Image.fromarray(cv2.cvtColor(renderer.draw_frame(self.f,exclude,self.material),cv2.COLOR_BGR2RGB))
 def paint(self,id,source_frame=None):
  renderer=self.configure();layer=self.layers[id]
  if source_frame is not None and (layer.get('kind')=='video' or layer.get('content',{}).get('kind')=='video'):
   offset=round(layer.get('content',{}).get('sourceStart',0)*self.fps)
   layer={**layer,'sourceFrame':source_frame-offset}
  if self.kind=='timeline':return renderer.block_image(layer)
  return Image.fromarray(cv2.cvtColor(renderer.get_card(layer,self.f['palette']),cv2.COLOR_BGR2RGB))

def boundary_images(boundary,assets):
 compiled=plan('boundary',boundary=boundary)[0];w,h,fps=(boundary[k] for k in ('width','height','fps'))
 source=Surface(compiled['source'],assets,w,h,fps,boundary['from'].get('material'));target=Surface(compiled['target'],assets,w,h,fps,boundary['to'].get('material'))
 ids=[o['id'] for o in boundary['objects']];enter=boundary['enter'];a=source.canvas(ids);b=target.canvas(ids+enter)
 for f in compiled['frames']:
  if f['frame']==0:yield source.canvas();continue
  if f['frame']==boundary['frames']-1:yield target.canvas();continue
  im=Image.blend(a,b,f['chrome'])
  if drift.enabled(target.material):
   m=drift.options(target.material);moving=[(o['id'],o['box'],f['chrome']) for o in f['objects']]+[(o['id'],o['box'],f['chrome']*o['opacity']) for o in f['enter']]
   halo=drift.background((w,h),moving,f['frame']/fps*m['driftSpeed'],opacity=m['driftOpacity'],gain=m['driftGain'],protect_top=round(h*.06),field=False);im.paste(halo,(0,0),halo)
  for o in f['objects']:
   _,_,bw,bh=rect(o['box']);clock=o['sourceFrame']
   old=source.paint(o['id'],clock).resize((bw,bh),Image.Resampling.LANCZOS)
   new=target.paint(o['id'],clock).resize((bw,bh),Image.Resampling.LANCZOS)
   paste(im,Image.blend(old,new,o['appearance']),o['box'])
  for o in f['enter']:paste(im,target.paint(o['id']),o['box'],o['opacity'])
  yield im

def render_boundary(boundary,assets,output):
 encode(boundary_images(boundary,assets),output,boundary['width'],boundary['height'],boundary['fps'])

if __name__=='__main__':
 spec=json.loads(Path(sys.argv[1]).read_text());assets=Path(sys.argv[3]);output=Path(sys.argv[2]);
 if 'boundary' in spec:render_boundary(spec['boundary'],assets,output)
 else:
  g=spec['graph'];encode((draw_graph(g,f,assets) for f in plan('graph',graph=g)),output,g['width'],g['height'],g['fps'])
