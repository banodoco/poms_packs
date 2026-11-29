#!/usr/bin/env python3
"""Real App browser loader checks; requires an App checkout and Chrome."""
import copy, hashlib, json, os, subprocess, sys, tempfile, zipfile
from pathlib import Path
from PIL import Image

APP=Path(sys.argv[1]).resolve()
HERE=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix='astrid-loader-test-') as tmp:
 root=Path(tmp);assets=root/'assets';assets.mkdir()
 subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=blue:s=320x180:r=24:d=1','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-shortest','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(assets/'one.mp4')],check=True)
 Image.new('RGB',(320,180),'orange').save(assets/'two.webp','WEBP')
 blobs=[(assets/'one.mp4').read_bytes(),(assets/'two.webp').read_bytes()];hashes=[hashlib.sha256(b).hexdigest() for b in blobs]
 media=[{'sha256':h,'size':len(b),'media_type':mime,'original_name':name} for h,b,mime,name in zip(hashes,blobs,['video/mp4','image/webp'],['one.mp4','two.webp'])]
 transcript=f'transcripts/{hashes[0]}.whisper.json'
 manifest={'format':'astrid.timeline/1','name':'Loader fixture','media':media,'transcripts':[transcript],'elements':[]}
 registry={'assets':{f'a{i}':{'media_id':f'sha256:{h}','type':media[i]['media_type'],'duration':1,'resolution':'320x180'} for i,h in enumerate(hashes)}}
 config={'output':{'resolution':'320x180','fps':24,'file':'out.mp4'},'tracks':[{'id':'V1','kind':'visual','label':'Video'}],'clips':[{'id':f'c{i}','track':'V1','clipType':'media','at':i,'hold':1,'asset':f'a{i}'} for i in range(2)]}
 timeline={'schema_version':1,'project_id':'p','timeline_id':'t','parent':{'name':'Loader timeline','config':config,'registry':registry}}
 def archive(path,bad=False,element=False,pinbad=False,shot=False,animation=False,bad_effect=False,bad_animations=False,colour=False,pinned_animation=False,detached_audio=False):
  m=copy.deepcopy(manifest);t=copy.deepcopy(timeline)
  if detached_audio:
   t['parent']['config']['tracks'].append({'id':'A1','kind':'audio','label':'Audio'})
   t['parent']['config']['clips'].append({'id':'detached','track':'A1','clipType':'media','at':0,'hold':1,'asset':'a0'})
  if pinned_animation:
   revision='sha256:09acf51ae8c9836b240d510c60847405b77cb77ee7ac117521e485755600b84c'
   t['parent']['config']['clips'][0]['elementRef']={'packId':'rendering','kind':'animation','id':'slide-up','revision':revision}
   m['elements']=[{'packId':'rendering','kind':'animation','id':'slide-up','pinned':True,'revision':revision}]
  if colour:
   t['parent']['config']['clips'][0]['clipType']='audio-reactive-colour';t['parent']['config']['clips'][0]['params']={'initialColor':'#21cc77'}
   m['elements']=[{'packId':'rendering','kind':'effect','id':'audio-reactive-colour','pinned':False,'revision':None}]
  if bad_effect:t['parent']['config']['clips'][0]['effects']={'notInstalled':1}
  if bad_animations:
   t['parent']['config']['clips'][0]['animations']=[{'id':'ken-burns'}]
   m['elements']=[{'packId':'','kind':'animation','id':'ken-burns','pinned':False,'revision':''}]
  if animation:
   t['parent']['config']['clips'][0]['continuous']={'type':'ken-burns'}
   m['elements']=[{'packId':'','kind':'animation','id':'ken-burns','pinned':False,'revision':''}]
  if shot:t['shots']={'s1':{'payload':{'name':'Child timeline'}}}
  if element:
   t['parent']['config']['clips'][1]['transition']={'type':'cross-fade','duration':.2}
   m['elements']=[{'packId':'rendering','kind':'transition','id':'cross-fade','pinned':pinbad,'revision':'sha256:incorrect' if pinbad else None}]
  with zipfile.ZipFile(path,'w',compression=zipfile.ZIP_STORED) as z:
   z.writestr('manifest.json',json.dumps(m));z.writestr('timeline.json',json.dumps(t));z.writestr(transcript,json.dumps({'schema':'media.transcript/v1','media_id':f'sha256:{hashes[0]}','source_id':'whisper','segments':[{'start':0,'end':.5,'text':'A test'}]}))
   for i,(h,b) in enumerate(zip(hashes,blobs)):z.writestr(f'media/{h}',(bytes([b[0]^1])+b[1:]) if bad and i==0 else b)
 archive(root/'valid.astrid');archive(root/'bad.astrid',True);archive(root/'transition.astrid',element=True);archive(root/'bad-pin.astrid',element=True,pinbad=True);archive(root/'shot.astrid',shot=True);archive(root/'animation.astrid',animation=True);archive(root/'bad-effect.astrid',bad_effect=True);archive(root/'bad-animations.astrid',bad_animations=True);archive(root/'colour.astrid',colour=True);archive(root/'pinned-animation.astrid',pinned_animation=True);archive(root/'detached.astrid',detached_audio=True)
 env={**os.environ,'ASTRID_DEMO_BROWSER':os.environ.get('ASTRID_DEMO_BROWSER','chrome')}
 def call(name,mode,*args):
  return subprocess.run([str(HERE/'local.sh'),str(APP),str(root/name),mode,*map(str,args)],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 result=call('inspect','inspect','--timeline',root/'valid.astrid');assert result.returncode==0,result.stdout
 info=json.loads(result.stdout);assert len(info['clips'])==2 and {a['sha256'] for a in info['assets']}==set(hashes)
 result=call('bad','smoke','--timeline',root/'bad.astrid');assert result.returncode and 'SHA-256 digest does not match' in result.stdout,result.stdout
 assert not (root/'bad/smoke/smoke-receipt.json').exists()
 result=call('transition','inspect','--timeline',root/'transition.astrid');assert result.returncode==0,result.stdout
 result=call('bad-pin','inspect','--timeline',root/'bad-pin.astrid');assert result.returncode and 'Unavailable pinned revision' in result.stdout,result.stdout
 result=call('animation','inspect','--timeline',root/'animation.astrid');assert result.returncode==0,result.stdout
 result=call('shot','inspect','--timeline',root/'shot.astrid');assert result.returncode and 'shots and placements' in result.stdout,result.stdout
 result=call('colour','inspect','--timeline',root/'colour.astrid');assert result.returncode==0,result.stdout
 result=call('colour-smoke','smoke','--timeline',root/'colour.astrid','--seconds','1');assert result.returncode==0,result.stdout
 colour_receipt=json.loads((root/'colour-smoke/smoke/smoke-receipt.json').read_text());assert all(not item['media']['videos'] for item in colour_receipt['frameAudit'])
 mid=colour_receipt['observations'][0]['frame'];pixel=Image.open(root/'colour-smoke/smoke/frames'/f'{mid:05}.png').convert('RGB').getpixel((400,250));assert pixel[1]>150 and pixel[1]>pixel[0]*2,pixel
 result=call('pinned-animation','smoke','--timeline',root/'pinned-animation.astrid','--seconds','1');assert result.returncode and 'standalone animation slide-up' in result.stdout and 'App registry render error' in result.stdout,result.stdout
 assert not (root/'pinned-animation/smoke/smoke-receipt.json').exists()
 result=call('detached','smoke','--timeline',root/'detached.astrid','--seconds','1');assert result.returncode==0,result.stdout
 detached_receipt=json.loads((root/'detached/smoke/smoke-receipt.json').read_text());assert all(len(item['media']['videos'])==1 for item in detached_receipt['frameAudit'])
 result=call('bad-effect','inspect','--timeline',root/'bad-effect.astrid');assert result.returncode and 'unavailable effect notInstalled' in result.stdout,result.stdout
 result=call('bad-animations','inspect','--timeline',root/'bad-animations.astrid');assert result.returncode and 'unsupported animations' in result.stdout,result.stdout
 result=call('image','smoke','--timeline',root/'valid.astrid','--start','1','--seconds','1');assert result.returncode==0,result.stdout
 receipt=json.loads((root/'image/smoke/smoke-receipt.json').read_text());assert any(item['sourceFrame']>=24 and any(url.endswith('.webp') for url in item['media']['images']) for item in receipt['frameAudit'])
 fixtures=root/'fixtures';(fixtures/'home').mkdir(parents=True)
 definition={'id':'home','title':'Home example','fps':24,'canvas':{'width':1600,'height':900},'workspace':{'example':'light-study-v1'},'panels':{'inspector':'host:properties'},'duration':1,'poses':[{'at':0,'layout':'dock','panel':'inspector','lanes':[]}]}
 (fixtures/'home/definition.ts').write_text('export default '+json.dumps(definition)+';\n');env['ASTRID_DEMO_FIXTURES']=str(fixtures);env['ASTRID_DEMO_STEPPED_CLOCK']='1'
 result=call('home','smoke','--demo','home');assert result.returncode==0,result.stdout
 inline=copy.deepcopy(definition);inline['id']='bad-alias';inline['workspace']={'id':'p','projectName':'P','timelineId':'t','timelineName':'T','seed':{'config':copy.deepcopy(config),'registry':copy.deepcopy(registry)}}
 inline['workspace']['seed']['config']['clips'][0]['element_ref']={'id':'missing','kind':'effect','revision':'sha256:x','packId':'missing'}
 for item in inline['workspace']['seed']['registry']['assets'].values():item['file']='/astrid/light-study/passing-shapes.mp4';item.pop('media_id',None)
 (fixtures/'bad-alias').mkdir();(fixtures/'bad-alias/definition.ts').write_text('export default '+json.dumps(inline)+';\n')
 result=call('bad-alias','inspect','--demo','bad-alias');assert result.returncode and 'unsupported element_ref' in result.stdout,result.stdout
 invalid=copy.deepcopy(inline);invalid['id']='invalid-audio-revision';invalid['workspace']['seed']['config']['clips'][0].pop('element_ref');invalid['workspace']['seed']['config']['tracks'].append({'id':'A1','kind':'audio','label':'Audio'});invalid['workspace']['seed']['config']['clips'].append({'id':'audio','track':'A1','clipType':'media','at':0,'hold':1,'asset':'a0'});invalid['timeline']={'revisions':[{'at':0,'duration':.25,'clips':[{'id':'audio','label':'silently dropped'}]}]}
 (fixtures/'invalid-audio-revision').mkdir();(fixtures/'invalid-audio-revision/definition.ts').write_text('export default '+json.dumps(invalid)+';\n')
 result=call('invalid-audio-revision','smoke','--demo','invalid-audio-revision');assert result.returncode and 'label' in result.stdout,result.stdout
 assert not (root/'invalid-audio-revision/smoke/smoke-receipt.json').exists()
 result=call('boundary','full','--timeline',root/'valid.astrid','--start','.8','--seconds','.4');assert result.returncode==0,result.stdout
 full=json.loads((root/'boundary/full/receipt.json').read_text());records=full['records'];assert records[0]['sourceFrame']<24<=records[-1]['sourceFrame']
 first=Image.open(root/'boundary/full/frames/00000.png').convert('RGB').getpixel((400,250));last=Image.open(root/'boundary/full/frames'/f'{len(records)-1:05}.png').convert('RGB').getpixel((400,250))
 assert first[2]>first[0]+50 and last[0]>last[2]+50,(first,last)
 print('Browser workspace loader: multi-asset/transcript, digest rejection, decoded WebP and video-to-WebP playback passed')
