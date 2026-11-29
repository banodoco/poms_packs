#!/usr/bin/env python3
"""Real App browser loader checks; requires an App checkout and Chrome."""
import hashlib, json, os, subprocess, sys, tempfile, zipfile
from pathlib import Path
from PIL import Image

APP=Path(sys.argv[1]).resolve()
HERE=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix='astrid-loader-test-') as tmp:
 root=Path(tmp);assets=root/'assets';assets.mkdir()
 subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=blue:s=320x180:r=24:d=1','-c:v','libx264','-pix_fmt','yuv420p',str(assets/'one.mp4')],check=True)
 Image.new('RGB',(320,180),'orange').save(assets/'two.webp','WEBP')
 blobs=[(assets/'one.mp4').read_bytes(),(assets/'two.webp').read_bytes()];hashes=[hashlib.sha256(b).hexdigest() for b in blobs]
 media=[{'sha256':h,'size':len(b),'media_type':mime,'original_name':name} for h,b,mime,name in zip(hashes,blobs,['video/mp4','image/webp'],['one.mp4','two.webp'])]
 transcript=f'transcripts/{hashes[0]}.whisper.json'
 manifest={'format':'astrid.timeline/1','name':'Loader fixture','media':media,'transcripts':[transcript],'elements':[]}
 registry={'assets':{f'a{i}':{'media_id':f'sha256:{h}','type':media[i]['media_type'],'duration':1,'resolution':'320x180'} for i,h in enumerate(hashes)}}
 config={'output':{'resolution':'320x180','fps':24,'file':'out.mp4'},'tracks':[{'id':'V1','kind':'visual','label':'Video'}],'clips':[{'id':f'c{i}','track':'V1','clipType':'media','at':i,'hold':1,'asset':f'a{i}'} for i in range(2)]}
 timeline={'schema_version':1,'project_id':'p','timeline_id':'t','parent':{'name':'Loader timeline','config':config,'registry':registry}}
 def archive(path,bad=False):
  with zipfile.ZipFile(path,'w',compression=zipfile.ZIP_STORED) as z:
   z.writestr('manifest.json',json.dumps(manifest));z.writestr('timeline.json',json.dumps(timeline));z.writestr(transcript,json.dumps({'schema':'media.transcript/v1','media_id':f'sha256:{hashes[0]}','source_id':'whisper','segments':[{'start':0,'end':.5,'text':'A test'}]}))
   for i,(h,b) in enumerate(zip(hashes,blobs)):z.writestr(f'media/{h}',(bytes([b[0]^1])+b[1:]) if bad and i==0 else b)
 archive(root/'valid.astrid');archive(root/'bad.astrid',True)
 env={**os.environ,'ASTRID_DEMO_BROWSER':os.environ.get('ASTRID_DEMO_BROWSER','chrome')}
 def call(name,mode,*args):
  return subprocess.run([str(HERE/'local.sh'),str(APP),str(root/name),mode,*map(str,args)],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 result=call('inspect','inspect','--timeline',root/'valid.astrid');assert result.returncode==0,result.stdout
 info=json.loads(result.stdout);assert len(info['clips'])==2 and {a['sha256'] for a in info['assets']}==set(hashes)
 result=call('bad','smoke','--timeline',root/'bad.astrid');assert result.returncode and 'SHA-256 digest does not match' in result.stdout,result.stdout
 assert not (root/'bad/smoke/smoke-receipt.json').exists()
 result=call('image','smoke','--timeline',root/'valid.astrid','--start','1','--seconds','1');assert result.returncode==0,result.stdout
 receipt=json.loads((root/'image/smoke/smoke-receipt.json').read_text());assert receipt['captureMode']=='stepped' if 'captureMode' in receipt else receipt['frameAudit']
 print('Browser workspace loader: multi-asset/transcript inspect, digest rejection, decoded WebP smoke passed')
