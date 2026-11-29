#!/usr/bin/env python3
"""Exercise native transition overlap and numeric fades in real stepped capture."""
import copy,hashlib,json,os,shutil,subprocess,sys,zipfile
from pathlib import Path
from PIL import Image
app=Path(sys.argv[1]).resolve();root=Path(sys.argv[2]).resolve();root.mkdir(parents=True,exist_ok=False)
here=Path(__file__).resolve().parent
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=blue:s=320x180:r=24:d=2','-c:v','libx264','-pix_fmt','yuv420p',str(root/'video.mp4')],check=True)
Image.new('RGB',(320,180),'orange').save(root/'still.webp','WEBP')
blobs=[(root/'video.mp4').read_bytes(),(root/'still.webp').read_bytes()];hashes=[hashlib.sha256(b).hexdigest() for b in blobs]
media=[{'sha256':h,'size':len(b),'media_type':typ,'original_name':name} for h,b,typ,name in zip(hashes,blobs,['video/mp4','image/webp'],['video.mp4','still.webp'])]
base={'output':{'resolution':'320x180','fps':24,'file':'out.mp4'},'tracks':[{'id':'V1','kind':'visual','label':'Video'}],'clips':[{'id':f'c{i}','track':'V1','clipType':'media','at':i,'hold':1,'asset':f'a{i}'} for i in range(2)]}
registry={'assets':{f'a{i}':{'media_id':'sha256:'+h,'type':media[i]['media_type'],'duration':1,'resolution':'320x180'} for i,h in enumerate(hashes)}}
def archive(name,config,elements):
 manifest={'format':'astrid.timeline/1','name':name,'media':media,'transcripts':[],'elements':elements}
 timeline={'schema_version':1,'project_id':'p','timeline_id':'t','parent':{'name':'Timing','config':config,'registry':registry}}
 path=root/(name+'.astrid')
 with zipfile.ZipFile(path,'w',compression=zipfile.ZIP_STORED) as z:
  z.writestr('manifest.json',json.dumps(manifest));z.writestr('timeline.json',json.dumps(timeline))
  for h,b in zip(hashes,blobs):z.writestr('media/'+h,b)
 return path
transition=copy.deepcopy(base);transition['clips'][1]['transition']={'type':'cross-fade','duration':.2}
t=archive('transition',transition,[{'packId':'rendering','kind':'transition','id':'cross-fade','pinned':False,'revision':None}])
record=copy.deepcopy(base);record['clips'][0]['effects']={'fade_in':.25};r=archive('fade-record',record,[])
array=copy.deepcopy(base);array['clips'][0]['effects']=[{'fade_in':.25}];a=archive('fade-array',array,[])
ken=copy.deepcopy(base);ken['clips'][0]['continuous']={'type':'ken-burns'};k=archive('ken-burns',ken,[{'packId':'','kind':'animation','id':'ken-burns','pinned':False,'revision':''}])
auto=copy.deepcopy(base);auto['clips']=[{'id':'automation','track':'V1','clipType':'automation','at':0,'hold':1},{**auto['clips'][0],'at':.4,'transition':{'type':'cross-fade','duration':.2}}];u=archive('automation',auto,[{'packId':'','kind':'effect','id':'automation','pinned':False,'revision':''},{'packId':'rendering','kind':'transition','id':'cross-fade','pinned':False,'revision':None}])
hidden=copy.deepcopy(base);hidden['clips']=[{'id':'hidden','track':'V1','clipType':'media','asset':'a0','at':0,'hold':1,'hidden':True},{**hidden['clips'][0],'at':.4,'transition':{'type':'cross-fade','duration':.2}}];h=archive('hidden',hidden,[{'packId':'rendering','kind':'transition','id':'cross-fade','pinned':False,'revision':None}])
canonical=copy.deepcopy(base);canonical['clips']=canonical['clips'][:1];canonical['clips'][0]['app']={'canonicalTiming':{'occurrenceStartMs':500,'occurrenceDurationMs':500}};c=archive('canonical',canonical,[])
env={**os.environ,'ASTRID_DEMO_BROWSER':os.environ.get('ASTRID_DEMO_BROWSER','chrome')}
def run(name,path,*args):
 p=subprocess.run([str(here/'local.sh'),str(app),str(root/name),'full','--timeline',str(path),*args],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 (root/(name+'.log')).write_text(p.stdout)
 if p.returncode:raise AssertionError(f'{name} failed: see {root/(name+".log")}')
 return json.loads((root/name/'smoke/smoke-receipt.json').read_text())['frameAudit']
frames=run('overlap',t,'--start','.8','--seconds','.4')
for frame in frames:
 n=frame['sourceFrame'];v=len(frame['media']['videos']);i=len(frame['media']['images'])
 assert (v,i)==((1,0) if n<=19 else (1,1) if n<24 else (0,1)),(n,v,i)
assert any(f['sourceFrame']==19 for f in frames) and any(20<=f['sourceFrame']<24 for f in frames) and any(f['sourceFrame']>=24 for f in frames)
for name,path in [('record',r),('array',a)]:
 frames=run(name,path,'--seconds','.4')
 assert not frames[0]['media']['videos'] and any(f['media']['videos'] for f in frames[1:]),(name,frames)
frames=run('continuous',k,'--seconds','.4');assert all(len(f['media']['videos'])==1 for f in frames)
frames=run('automation-only-predecessor',u,'--seconds','.8')
assert all(not f['media']['videos'] for f in frames if f['sourceFrame']<=10) and any(f['media']['videos'] for f in frames if f['sourceFrame']>10),frames
frames=run('hidden-predecessor',h,'--seconds','.8');assert all(not f['media']['videos'] for f in frames if f['sourceFrame']<=10) and any(f['media']['videos'] for f in frames if f['sourceFrame']>10),frames
frames=run('canonical-bound',c,'--seconds','.8');assert all(not f['media']['videos'] for f in frames if f['sourceFrame']<12) and any(f['media']['videos'] for f in frames if f['sourceFrame']>=12),frames
# Moving the incoming clip changes its transition start; its overlap must be recomputed.
fixtures=root/'fixtures';demo=fixtures/'revision';(demo/'media').mkdir(parents=True)
shutil.copyfile(root/'video.mp4',demo/'media/video.mp4');shutil.copyfile(root/'still.webp',demo/'media/still.webp')
seed=copy.deepcopy(registry)
for index,name in enumerate(('video.mp4','still.webp')):
 seed['assets'][f'a{index}'].pop('media_id');seed['assets'][f'a{index}']['file']=f'./demos/revision/media/{name}'
definition={'id':'revision','title':'Revision','fps':48,'canvas':{'width':1600,'height':900},'workspace':{'id':'p','projectName':'P','timelineId':'t','timelineName':'T','seed':{'config':transition,'registry':seed}},'panels':{'inspector':'host:properties'},'duration':1.4,'poses':[{'at':0,'layout':'dock','panel':'inspector','lanes':[]}],'timeline':{'revisions':[{'at':.25,'duration':.2,'clips':[{'id':'c1','at':1.125}]}]},'playback':[{'at':0,'action':'play'}]}
(demo/'definition.ts').write_text('export default '+json.dumps(definition)+';\n')
revision_env={**env,'ASTRID_DEMO_FIXTURES':str(fixtures),'ASTRID_DEMO_STEPPED_CLOCK':'1'}
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'revision'),'smoke','--demo','revision'],env=revision_env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'revision.log').write_text(p.stdout);assert p.returncode==0,p.stdout
revised=json.loads((root/'revision/smoke/smoke-receipt.json').read_text())['frameAudit'];assert all(not f['media']['images'] for f in revised if f['sourceFrame']<=22) and any(f['sourceFrame']==23 and len(f['media']['videos'])==1 and len(f['media']['images'])==1 for f in revised),revised
# A long still keeps the total duration fixed while the visual edit lands.
fixed=copy.deepcopy(definition);fixed['id']='fixed-bound';fixed['fps']=24;fixedConfig=fixed['workspace']['seed']['config'];fixedConfig['tracks'].append({'id':'V2','kind':'visual','label':'Still'});fixedConfig['clips'].append({'id':'anchor','track':'V2','clipType':'media','at':0,'hold':4,'asset':'a1'})
for item in fixed['workspace']['seed']['registry']['assets'].values():item['file']=item['file'].replace('/revision/','/fixed-bound/')
fDir=fixtures/'fixed-bound';shutil.copytree(demo/'media',fDir/'media');(fDir/'definition.ts').write_text('export default '+json.dumps(fixed)+';\n')
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'fixed-bound'),'smoke','--demo','fixed-bound'],env=revision_env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'fixed-bound.log').write_text(p.stdout);assert p.returncode==0,p.stdout
fixedFrames=json.loads((root/'fixed-bound/smoke/smoke-receipt.json').read_text())['frameAudit'];assert next(f for f in fixedFrames if f['frame']==9)['sourceFrame']==8,fixedFrames
# Source-only replacements may have an unavailable local locator; they do not render.
source=copy.deepcopy(definition);source['id']='source-swap';source['fps']=24;sourceConfig=source['workspace']['seed']['config'];sourceConfig['tracks'].append({'id':'S1','kind':'visual','role':'source','label':'Reference'});sourceConfig['clips'].append({'id':'source','track':'S1','clipType':'media','at':0,'hold':1,'asset':'src'})
for item in source['workspace']['seed']['registry']['assets'].values():item['file']=item['file'].replace('/revision/','/source-swap/')
source['workspace']['seed']['registry']['assets'].update({'src':{'file':'./demos/source-swap/missing-original.mp4','type':'video/mp4','duration':1},'replacement':{'file':'./demos/source-swap/missing-replacement.mp4','type':'video/mp4','duration':1}})
source['timeline']={'revisions':[{'at':.25,'duration':.2,'clips':[{'id':'source','asset':'replacement'}]}]}
sDir=fixtures/'source-swap';shutil.copytree(demo/'media',sDir/'media');(sDir/'definition.ts').write_text('export default '+json.dumps(source)+';\n')
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'source-swap'),'smoke','--demo','source-swap'],env=revision_env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'source-swap.log').write_text(p.stdout);assert p.returncode==0,p.stdout
# Canonical occurrence edits must fail before capture, in both inspect and smoke.
bad=copy.deepcopy(definition);bad['id']='canonical-edit';bad['workspace']['seed']['config']['clips'][1]['app']={'canonicalTiming':{'occurrenceStartMs':1000,'occurrenceDurationMs':1000}}
for item in bad['workspace']['seed']['registry']['assets'].values():item['file']=item['file'].replace('/revision/','/canonical-edit/')
badDir=fixtures/'canonical-edit';shutil.copytree(demo/'media',badDir/'media');(badDir/'definition.ts').write_text('export default '+json.dumps(bad)+';\n')
for mode in ('inspect','smoke'):
 p=subprocess.run([str(here/'local.sh'),str(app),str(root/('canonical-edit-'+mode)),mode,'--demo','canonical-edit'],env=revision_env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 (root/('canonical-edit-'+mode+'.log')).write_text(p.stdout);assert p.returncode and 'Timeline revision 1 clip c1' in p.stdout and 'canonical timing' in p.stdout,p.stdout
 assert not (root/('canonical-edit-'+mode)/'smoke/smoke-receipt.json').exists()
# Transcript-only native extension must not block a supported numeric fade.
transcript=copy.deepcopy(definition);transcript['id']='transcript-fade';transcript.pop('timeline');transcript['nativeExtensions']=['haus.astrid.transcript-lane'];transcript['workspace']['seed']['config']['clips'][0]['effects']={'fade_in':.25}
for item in transcript['workspace']['seed']['registry']['assets'].values():item['file']=item['file'].replace('/revision/','/transcript-fade/')
tDir=fixtures/'transcript-fade';shutil.copytree(demo/'media',tDir/'media');(tDir/'definition.ts').write_text('export default '+json.dumps(transcript)+';\n')
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'transcript-fade'),'smoke','--demo','transcript-fade'],env=revision_env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'transcript-fade.log').write_text(p.stdout);assert p.returncode==0,p.stdout
f=json.loads((root/'transcript-fade/smoke/smoke-receipt.json').read_text())['frameAudit'];assert not f[0]['media']['videos'] and any(x['media']['videos'] for x in f[1:]),f
# Valid archive integrity with a broken incoming image must fail at overlap.
broken=b'not a decodable webp';brokenHash=hashlib.sha256(broken).hexdigest();brokenMedia=copy.deepcopy(media);brokenMedia[1].update(sha256=brokenHash,size=len(broken));brokenRegistry=copy.deepcopy(registry);brokenRegistry['assets']['a1']['media_id']='sha256:'+brokenHash
bad=root/'broken.astrid'
with zipfile.ZipFile(bad,'w',compression=zipfile.ZIP_STORED) as z:
 z.writestr('manifest.json',json.dumps({'format':'astrid.timeline/1','name':'Broken','media':brokenMedia,'transcripts':[],'elements':[{'packId':'rendering','kind':'transition','id':'cross-fade','pinned':False,'revision':None}]}))
 z.writestr('timeline.json',json.dumps({'schema_version':1,'project_id':'p','timeline_id':'t','parent':{'name':'Timing','config':transition,'registry':brokenRegistry}}));z.writestr('media/'+hashes[0],blobs[0]);z.writestr('media/'+brokenHash,broken)
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'broken'),'smoke','--timeline',str(bad),'--start','.8','--seconds','.4'],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'broken.log').write_text(p.stdout);assert p.returncode and not (root/'broken/smoke/smoke-receipt.json').exists()
# A paused seek isolates image readiness from advancing playback.
seekDir=fixtures/'broken-seek';seekDir.mkdir();shutil.copyfile(bad,seekDir/'broken.astrid')
seek={'id':'broken-seek','title':'Broken image','fps':24,'canvas':{'width':1600,'height':900},'workspace':{'archive':'broken.astrid'},'panels':{'inspector':'host:properties'},'duration':.4,'poses':[{'at':0,'layout':'dock','panel':'inspector','lanes':[]}],'playback':[{'at':0,'action':'seek','to':.875}]}
(seekDir/'definition.ts').write_text('export default '+json.dumps(seek)+';\n')
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'broken-seek'),'smoke','--demo','broken-seek'],env=revision_env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'broken-seek.log').write_text(p.stdout);assert p.returncode and not (root/'broken-seek/smoke/smoke-receipt.json').exists(),p.stdout
details=json.loads((root/'broken-seek/smoke/frame-readiness-failure.json').read_text());expected=next(item for item in details['expectedImages'] if item['id']=='c1')
assert details['frame']==21 and details['observed']['frame']==21 and details['observed']['generation']==details['observed']['deliveredGeneration'] and details['coverOpacity']=='0',details
assert any(node.get('tag')=='SPAN' and node.get('presented')=='21' and node.get('decoded')=='true' and node.get('visible') for node in details['nodes']),details
assert any(node.get('tag')=='IMG' and node.get('src')==expected['src'] and node.get('state') in ('pending','error') and node.get('visible') for node in details['nodes']) or any(node.get('state')=='error' and node.get('clipId')=='c1' for node in details['nodes']),details
for effect in ('frame-overlay','end-spanning-layer'):
 config=copy.deepcopy(base);config['clips'][0]['clipType']=effect
 path=archive(effect,config,[{'packId':'local','kind':'effect','id':effect,'pinned':False,'revision':None}])
 p=subprocess.run([str(here/'local.sh'),str(app),str(root/effect),'smoke','--timeline',str(path),'--seconds','.4'],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 (root/(effect+'.log')).write_text(p.stdout);assert p.returncode and effect in p.stdout and 'readiness markers' in p.stdout and not (root/effect/'smoke/smoke-receipt.json').exists(),p.stdout
multi=root/'multi-transcript.astrid';names=[f'transcripts/{hashes[0]}.{source}.json' for source in ('whisper','alternate')]
with zipfile.ZipFile(multi,'w',compression=zipfile.ZIP_STORED) as z:
 z.writestr('manifest.json',json.dumps({'format':'astrid.timeline/1','name':'Multi','media':media,'transcripts':names,'elements':[]}));z.writestr('timeline.json',json.dumps({'schema_version':1,'project_id':'p','timeline_id':'t','parent':{'name':'Timing','config':base,'registry':registry}}))
 for h,b in zip(hashes,blobs):z.writestr('media/'+h,b)
 for name,source in zip(names,('whisper','alternate')):z.writestr(name,json.dumps({'schema':'media.transcript/v1','media_id':'sha256:'+hashes[0],'source_id':source,'segments':[]}))
p=subprocess.run([str(here/'local.sh'),str(app),str(root/'multi-transcript'),'smoke','--timeline',str(multi),'--seconds','.4'],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
(root/'multi-transcript.log').write_text(p.stdout);assert p.returncode and 'multiple transcript sources' in p.stdout and not (root/'multi-transcript/smoke/smoke-receipt.json').exists(),p.stdout
print('Real stepped cross-fade overlap, numeric fades and media-readiness negatives passed')
