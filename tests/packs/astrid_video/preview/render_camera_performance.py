"""Two adjacent composition panels and a single performer in world coordinates."""
from pathlib import Path
import copy,json,subprocess as sp,tempfile,hashlib
import cv2,numpy as np
from PIL import Image,ImageDraw,ImageFont

def clamp(x):return max(0,min(1,x))
def ease(x):x=clamp(x);return x*x*(3-2*x)
def travel(u):
 u=clamp(u);q=.10
 return u*u/(2*q*(1-q)) if u<q else 1-(1-u)**2/(2*q*(1-q)) if u>1-q else (u-q/2)/(1-q)
def plan(spec,w,h,fps):
 with tempfile.NamedTemporaryFile(suffix='.json',mode='w') as f:
  json.dump(spec,f);f.flush();p=sp.Popen(['node',str(Path(__file__).with_name('composition-plan.cjs')),f.name,str(w),str(h),str(fps)],stdout=sp.PIPE,text=True)
  yield json.loads(p.stdout.readline())
  for line in p.stdout:yield json.loads(line)
  assert p.wait()==0

def render_camera(spec,output,assets,w,h,fps):
 import render_composition as rc
 from quadtree_drift import options
 rc.configure(w,h,fps,assets);cfg=spec['cameraPerformance'];a=cfg['actor'];split=cfg['splitPose'];pan0,pan1=cfg['pan'];assert 0<pan0<pan1<spec['duration']
 left,right=copy.deepcopy(spec),copy.deepcopy(spec)
 for s in [left,right]:s.pop('cameraPerformance')
 left['composition']['poses']=left['composition']['poses'][:split];right['composition']['poses']=right['composition']['poses'][split:];right['composition']['poses'][0].update(at=0,transition={'type':'cut','duration':0})
 assert not left['composition'].get('accents') and not right['composition'].get('accents')
 L,R=plan(left,w,h,fps),plan(right,w,h,fps);lm,rm=next(L),next(R);assert lm['frames']==rm['frames'];n=lm['frames'];material={**options(),'showConnections':False}
 spr_dir=assets.parent/'performer/pack-assets';registry=json.loads((spr_dir/'registry.json').read_text());cell=registry['cell'];cw,ch=cell['width'],cell['height'];sh=round(a['size']*h);sw=round(sh*cw/ch);sprites={}
 for name,row in registry['sprites'].items():
  p=spr_dir/(name+'.png');assert hashlib.sha256(p.read_bytes()).hexdigest()==row['sha256'];strip=Image.open(p).convert('RGBA');assert strip.size==(row['frames']*cw,ch)
  sprites[name]=[strip.crop((i*cw,0,(i+1)*cw,ch)).resize((sw,sh),Image.Resampling.NEAREST) for i in range(row['frames'])]
 title=cfg['title'];face=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',round(h*title['fontHeight']))
 def actor_state(t):
  r0,r1=a['run'];e0,e1=a['exit'];x0,x1=a['startX'],a['finishX'];action='present-idle';idx=0;facing='left' if t<r0 else 'right';world=x0 if t<r0 else x1
  if t>=e1:return None
  if a.get('holdPoint'):facing=a.get('postRunFacing','right') if t>=r1 else 'left'
  if r0<=t<r1 or e0<=t<e1:
   b,c,start,end=(r0,r1,x0,x1) if t<r1 else (e0,e1,x1,a['exitX']);facing='right';world=start+(end-start)*travel((t-b)/(c-b));action='run';idx=int((t-b)*1000*1.6/registry['sprites']['run']['frameMs'])%len(sprites['run'])
  elif r1<=t<r1+.27:action='settle';idx=min(2,int((t-r1)/.09))
  elif a.get('holdPoint') and a['pointWindows'][0][0]<=t<e0:
   start,d=a['pointWindows'][0];action='point-up';idx=min(len(sprites[action])-1,int((t-start)/d*len(sprites[action])))
  else:
   for name,windows in [('lift',a['liftWindows']),('point-up',a['pointWindows'])]:
    for start,d in windows:
     if start<=t<start+d:action=name;idx=min(len(sprites[name])-1,int((t-start)/d*len(sprites[name])))
  return world,action,idx,facing
 enc=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r',str(fps),'-i','-','-an','-c:v','libx264','-threads','2','-preset','fast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(output)],stdin=sp.PIPE)
 audit=[]
 for k in range(n):
  lf,rf=next(L),next(R);t=k/fps;px=round(w*ease((t-pan0)/(pan1-pan0)));world=Image.new('RGBA',(w*2,h),lf['palette']['background'])
  if px<w:
   im=Image.fromarray(cv2.cvtColor(rc.draw_frame(lf,material=material),cv2.COLOR_BGR2RGB)).convert('RGBA');alpha=ease((t-title['fadeIn'][0])/(title['fadeIn'][1]-title['fadeIn'][0]));lay=Image.new('RGBA',(w,h));ImageDraw.Draw(lay).text((round(w*title['x']),round(h*title['y'])),title['text'],font=face,fill=(37,36,31,round(alpha*255)));im=Image.alpha_composite(im,lay);world.alpha_composite(im,(0,0))
  if px>0:
   im=Image.fromarray(cv2.cvtColor(rc.draw_frame(rf,material=material),cv2.COLOR_BGR2RGB)).convert('RGBA');world.alpha_composite(im,(w,0))
  state=actor_state(t)
  if state:
   x,name,i,facing=state;spr=sprites[name][i];source_facing=a.get('sourceFacing',{}).get(name,a.get('defaultSourceFacing','right'));spr=spr.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if facing!=source_facing else spr;world.alpha_composite(spr,(round(x*w-cell['anchorX']*sw/cw),round(a['footY']*h-cell['anchorY']*sh/ch)))
  enc.stdin.write(np.asarray(world.crop((px,0,px+w,h)).convert('RGB')).tobytes());audit.append({'frame':k,'cameraX':px,'actorWorldX':state[0]*w if state else None,'actorScreenX':state[0]*w-px if state else None,'action':state[1] if state else None,'spriteIndex':state[2] if state else None,'facing':state[3] if state else None,'cellHeight':sh if state else None})
 for g in (L,R):
  assert next(g,None) is None
 enc.stdin.close();assert enc.wait()==0 and len(audit)==n
 (output.parent/(output.stem+'-camera-audit.json')).write_text(json.dumps(audit,indent=2)+'\n');print('Continuous world-camera preview:',output,n,'frames',flush=True)
