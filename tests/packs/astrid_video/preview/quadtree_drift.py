"""Optional, deterministic offline material adapted from the approved Independent Drift demo.
The domain renderers supply real card geometry; this module paints background only.
No project assets, render order, or foreground painting are owned here.
"""
import hashlib, math, os, random, json
from functools import lru_cache
from PIL import Image, ImageDraw
W,H=960,540
PALETTE=[(212,103,27),(236,161,83),(252,208,158)]
def options(value=None):
    """Per-render options; no process-global mutation by the parallel runner."""
    if value is None:
        value=json.loads(os.environ.get('ASTRID_VIDEO_MATERIAL_OPTIONS','{}'))
        value={'backgroundTreatment':os.environ.get('ASTRID_VIDEO_BACKGROUND','classic'),**value}
    if not isinstance(value,dict):raise ValueError('Material options must be an object')
    o={'backgroundTreatment':'classic','driftSpeed':1.,'driftOpacity':1.,'driftGain':1.,'opaqueEntrance':False,'showConnections':True,'excludeObjects':[],**value}
    if o['backgroundTreatment'] not in ('classic','none','independent-drift'):raise ValueError('Unknown backgroundTreatment')
    for k,lo,hi in [('driftSpeed',0,3),('driftOpacity',0,1),('driftGain',1,3)]:
        v=o[k]
        if type(v) not in (int,float) or not math.isfinite(v) or not lo<=v<=hi:raise ValueError('Invalid '+k)
    if type(o['opaqueEntrance']) is not bool or type(o['showConnections']) is not bool or not isinstance(o['excludeObjects'],list) or any(not isinstance(i,str) for i in o['excludeObjects']):raise ValueError('Invalid material controls')
    return o

def enabled(value=None):return options(value)['backgroundTreatment']=='independent-drift'
def classic(value=None):return options(value)['backgroundTreatment']=='classic' 
def stable_id(id):return int.from_bytes(hashlib.sha256(str(id).encode()).digest()[:4],'big')
def smooth(x):
 x=max(0,min(1,x)); return x*x*(3-2*x)
def cue(t,a,b): return smooth((t-a)/(b-a))
def lerp(a,b,p):return a+(b-a)*p
def blend(a,b,p):return tuple(round(lerp(x,y,p)) for x,y in zip(a,b))

def square(draw,x,y,s,color,alpha,r=0):
 l,top=round(x-s/2),round(y-s/2); rr,bb=round(x+s/2)-1,round(y+s/2)-1
 if rr<l or bb<top:return
 draw.rounded_rectangle((l,top,rr,bb),radius=min(round(r),max(0,(rr-l)//2)),fill=(*color,round(alpha*255)))

# A quadtree leaf is replaced by its four quarters, not overlaid with them.
# Initially all four have the parent colour and touch, then seams open and
# colours differentiate. At rest those operations reverse.
# All descendants tile the exact parent footprint at zero separation.
QUADS=((-1,-1),(1,-1),(-1,1),(1,1))
def cell(draw,x,y,s,color,split,deep,idx,opacity):
 gap=3.8*split*s/76; hs=s/2
 for j,(sx,sy) in enumerate(QUADS):
  xx=x+sx*(s/4+gap/2);yy=y+sy*(s/4+gap/2)
  c=blend(color,PALETTE[(idx+j+1)%3],smooth(split))
  p=deep*split if (j+idx)%3==0 else 0
  g=gap*.32*p
  for k,(ux,uy) in enumerate(QUADS):
   square(draw,xx+ux*(hs/4+g/2),yy+uy*(hs/4+g/2),hs/2,blend(c,PALETTE[(idx+j+k)%3],p),opacity,0)

# Independent, irregular scatter keyposes, preserving individual root identities.
KEYS=[0,2.5,4.6,6.65,8.8]
SIDES=['t']*4+['b']*4+['l']*3+['r']*3

@lru_cache(maxsize=256)
def pattern(seed):
 rng=random.Random(seed)
 sizes=[rng.uniform(32,73) for _ in SIDES]
 colors=[PALETTE[rng.randrange(3)] for _ in SIDES]
 opacity=[rng.uniform(.62,1) for _ in SIDES]
 poses=[]
 for t in KEYS:
  pos=[]
  for n in (4,4,3,3):
   for u in sorted(rng.uniform(-.49,.49) for _ in range(n)):
    pos.append((u,rng.uniform(-22,27)))
  poses.append(pos)
 return sizes,colors,opacity,poses


def halo(draw,cx,cy,w,h,t,opacity,phase=0):
 sc=min(w/370,h/260,1.3); sizes,colors,alphas,poses=pattern(phase)
 if sc<.035:return
 t=(t+(phase%100)/100)%17.6; t=t if t<=8.8 else 17.6-t
 k=next((i for i in range(len(KEYS)-1) if t<KEYS[i+1]),len(KEYS)-2)
 p=cue(t,KEYS[k],KEYS[k+1]); rows=[]
 for j,side in enumerate(SIDES):
  u=lerp(poses[k][j][0],poses[k+1][j][0],p); v=lerp(poses[k][j][1],poses[k+1][j][1],p)*sc
  if side=='t':x,y=u*w,-h/2-v
  elif side=='b':x,y=u*w,h/2+v
  elif side=='l':x,y=-w/2-v,u*h
  else:x,y=w/2+v,u*h
  drift=math.sin(math.pi*p)*3*sc
  x+=math.sin(t*1.5+j*2.1)*drift;y+=math.cos(t*1.23+j*1.3)*drift
  rows.append([x,y,sizes[j]*sc])
 # Stable local coordinates survive resizing of the card.
 # Root paths are continuously interpolated in local coordinates.
 for j,(x,y,s) in enumerate(rows):
  split=cue(t,1.2+j*.055,2.4+j*.065)*(1-cue(t,5.7+j*.045,7.1+j*.04))
  split=max(split,cue(t,7.2+j*.035,7.8+j*.035)*(1-cue(t,8.25+j*.015,8.85+j*.01)))
  deep=cue(t,2.6+j*.04,3.9+j*.03)*(1-cue(t,4.9+j*.04,6.1+j*.03))
  cell(draw,cx+x,cy+y,s,colors[j],split,deep,j,opacity*alphas[j])

# A mixed field with independent paths, signed responses and family rhythms.
rng=random.Random(1077)
FIELD=[]
for j,(x,y,count) in enumerate([(105,145,1),(230,466,3),(460,140,1),(760,152,3),(860,230,1),(852,458,2),(105,405,2),(510,470,1),(680,488,1),(350,145,2),(90,268,1),(902,335,1),(600,160,1),(390,494,1)]):
 s=rng.choice([14,18,22,27,34]) if count==1 else rng.choice([24,28,34])
 FIELD.append(dict(x=x,y=y,s=s,count=count,ang=rng.uniform(0,2*math.pi),phase=rng.uniform(0,2*math.pi),omega=rng.uniform(.4,.85),alpha=rng.uniform(.11,.21),gain=rng.uniform(-.16,.16),amp=rng.uniform(18,40)))
def satellites(d,items,t):
 targets=[]
 for j,g in enumerate(FIELD):
  x,y=g['x'],g['y']; ws=[a/(1+((cx-x)**2+(cy-y)**2)/90000) for cx,cy,w,h,a in items]
  total=sum(ws); ax=sum(q[0]*v for q,v in zip(items,ws))/total if total else 480; ay=sum(q[1]*v for q,v in zip(items,ws))/total if total else 300
  dx,dy=ax-480,ay-300; th=g['ang']; gain=g['gain'];ph=g['phase']; k=g['omega']; amp=g['amp']
  xx=x+amp*(math.sin(k*t+ph)-math.sin(ph))*.62+gain*(dx*math.cos(th)-dy*math.sin(th))
  yy=y+amp*(math.cos(k*.81*t+ph)-math.cos(ph))*.50+gain*(dx*math.sin(th)+dy*math.cos(th))
  extent=g['s']*(2.4 if g['count']>1 else 1.2)
  xx=max(20+extent/2,min(W-20-extent/2,xx));yy=max(108+extent/2,min(H-18-extent/2,yy))
  targets.append((xx,yy,extent))
 rows=targets
 for j,(g,(xx,yy,extent)) in enumerate(zip(FIELD,rows)):
  s=g['s']; ph=g['phase']; k=g['omega']; count=g['count']; a=g['alpha']
  if count==1:
   sp=(.5+.5*math.sin(t*k+ph)) if j%4==0 else 0
   cell(d,xx,yy,s,PALETTE[j%3],sp,0,j,a)
  else:
   spacing=2.5+4*(.5+.5*math.sin(t*k+ph)); half=s*.5
   offsets=[(-half-spacing/2,-half-spacing/2,s),(half+spacing/2,-half-spacing/2,s)]
   if count==3:offsets.append((-half-spacing/2,half+spacing/2,s))
   angle=(j%4)*math.pi/2
   for i,(ox,oy,size) in enumerate(offsets):
    u=ox*math.cos(angle)-oy*math.sin(angle);v=ox*math.sin(angle)+oy*math.cos(angle)
    sp=smooth(.5+.5*math.sin(t*(k+.13)+ph+i*.9)); deep=smooth((sp-.65)/.35)*.5
    cell(d,xx+u,yy+v,size,PALETTE[(j+i)%3],sp,deep,j+i,a*(.86+.14*(i%2)))


def background(size,items,t,opacity=1,protect_top=0,gain=1,field=True):
    """Paint a transparent rear layer from (stable id, actual pixel box[, weight]) items.
    Direct evaluation supports arbitrary seek order and endpoint repainting.
    ``weight`` (0..1, default 1) fades an item's halo and its pull on the field, so
    clusters can arrive and leave with their item instead of popping. ``field=False``
    paints only the item halos (e.g. for objects travelling across a scene boundary).
    """
    w,h=size; valid={}
    for item in items:
        id,b=item[0],item[1];weight=float(item[2]) if len(item)>2 else 1.
        x,y,bw,bh=(b[k] for k in ('x','y','width','height'))
        if weight>0 and min(bw,bh)>0 and x<w and y<h and x+bw>0 and y+bh>0:
            valid[id]=((x+bw/2)*W/w,(y+bh/2)*H/h,bw*W/w,bh*H/h,min(1.,weight))
    field_layer=Image.new('RGBA',(W,H))
    if field:satellites(ImageDraw.Draw(field_layer),list(valid.values()),t)
    local=Image.new('RGBA',(W,H));d=ImageDraw.Draw(local)
    for id,(cx,cy,bw,bh,a) in valid.items():halo(d,cx,cy,bw,bh,t,.34*opacity*a,phase=stable_id(id))
    if opacity!=1:field_layer.putalpha(field_layer.getchannel('A').point(lambda a:round(a*opacity)))
    layer=Image.alpha_composite(field_layer,local).resize(size,Image.Resampling.NEAREST)
    # Richer material: retain the original motion, hues, and geometry; raise alpha only.
    if gain!=1:layer.putalpha(layer.getchannel('A').point(lambda a:min(255,round(a*gain))))
    if protect_top:ImageDraw.Draw(layer).rectangle((0,0,w,protect_top-1),fill=(0,0,0,0))
    return layer
