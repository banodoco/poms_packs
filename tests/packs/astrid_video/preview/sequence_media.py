"""Video inputs used by the sequence rasterizer, with verified capture overrides."""
from functools import lru_cache
from pathlib import Path
import hashlib

def digest(path):
 h=hashlib.sha256()
 with Path(path).open('rb') as file:
  for chunk in iter(lambda:file.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()

class Video:
 def __init__(self,path):
  import cv2
  self.cv2=cv2
  self.cap=cv2.VideoCapture(str(path));self.rate=self.cap.get(cv2.CAP_PROP_FPS);self.count=int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT));self.last=-1;self.im=None
  if not self.cap.isOpened() or not self.count:raise ValueError(str(path))
 def get(self,i):
  i=min(self.count-1,max(0,i))
  if i==self.last:return self.im
  from PIL import Image
  cv2=self.cv2
  if i!=self.last+1:self.cap.set(cv2.CAP_PROP_POS_FRAMES,i)
  ok,f=self.cap.read();assert ok,i;self.last=i;self.im=Image.fromarray(cv2.cvtColor(f,cv2.COLOR_BGR2RGB));return self.im

class SequenceMedia:
 def __init__(self,assets,overrides):self.assets=Path(assets);self.overrides=overrides;self.used={}
 @lru_cache(None)
 def source(self,slot,kind):
  if kind!='video':
   from PIL import Image
   return Image.open(self.assets/(slot+'.png')).convert('RGBA')
  item=self.overrides.get(slot)
  path=Path(item['path']) if item else self.assets/(slot+'.mp4')
  actual=digest(path)
  if item and actual!=item['sha256']:raise ValueError(f'App demo intermediate digest mismatch: {slot}')
  video=Video(path)
  self.used[slot]={'path':str(path.resolve()),'sha256':actual,'kind':'app-demo-intermediate' if item else 'asset'}
  return video
 def verify(self):
  for slot,item in self.used.items():
   if digest(item['path'])!=item['sha256']:raise ValueError(f'Sequence media changed during render: {slot}')
  return self.used
