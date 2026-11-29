"""Derive reusable 96x88 lift/point poses from canonical juggler source. No scene timing."""
from PIL import Image, ImageDraw
from pathlib import Path
import numpy as np, json, hashlib, shutil, argparse
ROOT=Path(__file__).resolve().parent
AS=ROOT/'pack-assets'
parser=argparse.ArgumentParser();parser.add_argument('--pack-assets',type=Path,required=True);BASE=parser.parse_args().pack_assets
AS.mkdir(exist_ok=True)
source=Image.open(BASE/'juggler-original.png').convert('RGBA')
# The source juggler faces left. Preserve its head, torso, feet and tail. Redraw only paws.
orig=source.crop((0,0,47,77)); arr=np.array(orig)
# Remove the existing arms and restore the torso's pixel outline. The mask is authored against the original 47x77 cell.
for y in range(21,43):
    if y<=27: left={21:13,22:13,23:13,24:12,25:11,26:11,27:10}[y]
    elif y<=35: left={28:10,29:10,30:10,31:10,32:9,33:9,34:9,35:9}[y]
    else: left={36:8,37:8,38:8,39:9,40:9,41:9,42:10}[y]
    right={21:26,22:25,23:25,24:25,25:25,26:25,27:24,28:24,29:24,30:24,31:24,32:24,33:24,34:24,35:24,36:24,37:24,38:24,39:24,40:24,41:25,42:25}[y]
    arr[y,:left]=0; arr[y,right+1:]=0
    arr[y,left]=[21,19,17,255];arr[y,right]=[21,19,17,255]
    # repair black seam where old arm connected to chest
    if y>=28 and y<=38:
        arr[y,left+1]=[247,230,207,255]
        arr[y,right-1]=[255,122,46,255]
body=Image.fromarray(arr)
black=(21,19,17,255); orange=(255,122,46,255)
def limb(draw,pts,outer=8,inner=5):
    pts=[(round(x),round(y)) for x,y in pts]
    draw.line(pts,fill=black,width=outer,joint='curve')
    for x,y in pts: draw.rectangle((x-outer//2,y-outer//2,x+(outer-1)//2,y+(outer-1)//2),fill=black)
    draw.line(pts,fill=orange,width=inner,joint='curve')
    for x,y in pts: draw.rectangle((x-inner//2,y-inner//2,x+inner//2,y+inner//2),fill=orange)
def lerp(a,b,u):return tuple(x+(y-x)*u for x,y in zip(a,b))
def pose(u,v, crouch=0, stretch=0):
    # Wide sweep with paws well above shoulder height, balanced on planted feet.
    # Work in the source animal's pixel grid, not interpolated individual crops.
    im=Image.new('RGBA',(76,86));d=ImageDraw.Draw(im)
    off=lambda p:(p[0]+15,p[1]+3)
    far=[(12,32),lerp((7,39),(-2,19),u),lerp((10,46),(-8,6),u)]
    near=[(23,35),lerp((30,43),(39,22),v),lerp((28,49),(45,7),v)]
    limb(d,list(map(off,far)),8,5);im.alpha_composite(body,(15,3))
    d=ImageDraw.Draw(im);limb(d,list(map(off,near)),9,6)
    d.line([off((22,35)),off(lerp((26,38),(30,30),v))],fill=orange,width=5)
    # Slight anticipatory compress / recoil and upward stretch about ground anchor.
    # Keep the original head and tail silhouette; nearest-neighbour preserves pixels.
    sy=1-.12*crouch+.035*stretch
    cropped=im.crop((0,0,76,80));hh=round(80*sy)
    cropped=cropped.resize((76,hh),Image.Resampling.NEAREST)
    cell=Image.new('RGBA',(96,88));cell.alpha_composite(cropped,(10,80-hh));return cell

def sheet(name,frames):
    result=Image.new('RGBA',(96*len(frames),88))
    for i,f in enumerate(frames):result.alpha_composite(f.transpose(Image.Transpose.FLIP_LEFT_RIGHT),(96*i,0))
    result.save(AS/(name+'.png'))
    return {'frames':len(frames),'frameMs':83,'loop':False,'sha256':hashlib.sha256((AS/(name+'.png')).read_bytes()).hexdigest()}
# Anticipate, swing wide and high, hold a flourish, then follow through.
vals=[(0,0,0,0),(.03,.03,.6,0),(.10,.08,1,0),(.43,.31,.5,0),(.88,.79,0,1),(1,1,0,1),(1,1,0,1),(1,1,0,1),(.94,.96,0,.7),(.68,.76,0,.2),(.25,.33,0,0),(0,0,0,0)]
registry={'lift':sheet('lift',[pose(*v) for v in vals]),'point-up':sheet('point-up',[pose(v[0],v[1]*.16,v[2]*.6,v[3]) for v in vals]),'present-idle':sheet('present-idle',[pose(0,0)])}
for name in ('run','settle'):
 shutil.copy2(BASE/(name+'.png'),AS/(name+'.png'))
 registry[name]={'frames':11 if name=='run' else 3,'frameMs':70 if name=='run' else 90,'loop':name=='run','sha256':hashlib.sha256((AS/(name+'.png')).read_bytes()).hexdigest()}
shutil.copy2(BASE/'juggler-original.png',AS/'juggler-original.png')
(AS/'registry.json').write_text(json.dumps({'cell':{'width':96,'height':88,'anchorX':48,'anchorY':80},'source':'canonical pack juggler-original.png; dramatic hand-authored sweep with anticipation and overhead hold, fixed ground anchor; review candidates','sprites':registry},indent=2)+'\n')
# preview contact sheet
names=['lift','point-up']; contact=Image.new('RGB',(96*6*2,88*4*2),'#f5f1e8')
for n,name in enumerate(names):
 s=Image.open(AS/(name+'.png'))
 for i,k in enumerate([0,2,4,5,9,11]):
  f=s.crop((k*96,0,(k+1)*96,88)).resize((192,176),Image.Resampling.NEAREST)
  contact.paste(f,(i*192,n*352),f)
contact.crop((0,0,1152,528)).save(ROOT/'gesture-review.png')
