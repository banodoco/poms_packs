"""Real moving-media proof: not just checking geometry numbers."""
import json,subprocess as sp,tempfile
from pathlib import Path
from PIL import Image
import numpy as np
from render_scene import boundary_images
P=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as d:
 assets=Path(d);b=json.loads(sp.check_output(['node',str(P/'test-boundary.cjs'),'--fixture'],text=True))
 proc=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s','160x90','-r','24','-i','-','-c:v','libx264','-pix_fmt','yuv420p',str(assets/'motion.mp4')],stdin=sp.PIPE)
 for f in range(72):proc.stdin.write(Image.new('RGB',(160,90),('red' if f<4 else 'lime' if f<8 else 'blue')).tobytes())
 proc.stdin.close();assert proc.wait()==0
 frames=list(boundary_images(b,assets));assert len(frames)==12
 for i,c in [(0,0),(6,1),(11,2)]:
  a=np.array(frames[i]).astype(int);mask=(a[:,:,c]>150)&(a[:,:,(c+1)%3]<80)&(a[:,:,(c+2)%3]<80);assert mask.sum()>100,(i,mask.sum())
 # Prove the advancing media was actually painted at each endpoint and midpoint.
 print('PASS: actual red → green → blue video frames survive timeline-to-composition movement; no screenshot crops.')
