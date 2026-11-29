"""Declarative offline project runner; domain renderers own scene appearance."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import argparse,json,subprocess as sp,shutil,hashlib,os,tempfile
from render_scene import plan,render_boundary
from encode import encode_project,write_receipt
from app_demo import capture_cached
from sequence_media import digest as media_digest
from quadtree_drift import options
P=Path(__file__).resolve().parent

def run(*a,env=None):sp.run([str(x) for x in a],check=True,env=env)
def read(p):return json.loads(p.read_text())
def write(p,o):p.write_text(json.dumps(o,indent=2)+'\n')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def count(p):return int(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',str(p)],text=True))
def listing(p,files):p.write_text(''.join(f"file '{x.as_posix()}'\n" for x in files));return p

def render_project(root,manifest):
 root=root.resolve();m=read(manifest);assets=root/'assets';out=root/'output';out.mkdir(exist_ok=True);resolved=out/'resolved';resolved.mkdir(exist_ok=True)
 keys=('backgroundTreatment','driftSpeed','driftOpacity','driftGain','opaqueEntrance','showConnections','excludeObjects')
 default=options({k:m[k] for k in keys if k in m})
 w,h,fps=(m[x] for x in ('width','height','fps'));by={s['id']:s for s in m['renderOrder']};specs={};anchors={};capture_tracks={};capture_sources={};capture_details={};scene_inputs={};finished=set();pending=list(by)
 materials={id:options({**default,**{k:s[k] for k in keys if k in s}}) for id,s in by.items()}
 assert len(by)==len(m['renderOrder']) and len(set(m['cut']))==len(m['cut'])
 publishers=[s['publishAsset'] for s in m['renderOrder'] if s.get('publishAsset')]
 if len(publishers)!=len(set(publishers)):raise ValueError('Duplicate published asset')
 for claim in m.get('proofClaims',[]):
  if not isinstance(claim,dict) or set(claim)!={'capture','scene','claim'} or not isinstance(claim['claim'],str) or not claim['claim'].strip():raise ValueError('Invalid proof claim')
  source=claim['capture'];scene=claim['scene']
  if source not in by or by[source]['engine']!='app-demo' or not by[source].get('publishAsset') or scene not in by or scene not in m['cut'] or source not in by[scene].get('dependsOn',[]) or by[scene]['engine']!='continuous-sequence':raise ValueError('Proof claim needs a dependent capture and cut scene')
 cursor=0
 for id in m['cut']:
  row=by[id];assert row['startFrame']==cursor and row['endFrame']>cursor;cursor=row['endFrame']
 assert cursor==m['frames']
 def length(id):return by[id]['endFrame']-by[id]['startFrame']
 def endpoint(id,frame):
  s=specs[id];engine={'agent-at-work':'activity','living-composition':'composition','timeline-assembly':'timeline'}[by[id]['engine']]
  return dict(source=dict(engine=engine,params=s['composition'] if engine=='composition' else s['params'],**({'mode':s.get('mode','assemble')} if engine=='timeline' else {})),frames=length(id),frame=frame,material=materials[id])
 def render(id):
  row=by[id];n=length(id);dest=root/row['output'];engine=row['engine'];path=resolved/(id+'.json')
  if engine=='app-demo':
   app=os.environ.get('ASTRID_APP_CHECKOUT')
   if not app:raise ValueError('ASTRID_APP_CHECKOUT is required for app-demo')
   fixtures=Path(row['fixtures']);fixtures=fixtures if fixtures.is_absolute() else root/fixtures
   cached,receipt,reused=capture_cached(app,fixtures,row['demo'],out/'app-demo-cache')
   compiled=read(cached/'full/compiled-project.json')
   if (compiled['canvas']['width'],compiled['canvas']['height'],compiled['fps'],compiled['totalFrames'])!=(w,h,fps,n):raise ValueError(f'App demo {id} dimensions, fps or duration differ from project')
   if row.get('entry'):raise ValueError('App demo does not support generated entry boundaries')
   if row.get('publishAsset'):
    track=read(cached/'full/anchors.json')
    if (track.get('width'),track.get('height'),track.get('fps'))!=(w,h,fps) or len(track.get('frames',[]))!=compiled['totalFrames']:raise ValueError('Incomplete or mismatched App demo anchor track')
    track['frameCount']=compiled['totalFrames']
    source=cached/'full/intermediate.mkv'
    probe=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=codec_name,width,height,r_frame_rate,nb_read_frames','-of','json',str(source)]))['streams']
    if len(probe)!=1 or probe[0].get('codec_name')!='ffv1' or (probe[0].get('width'),probe[0].get('height'),probe[0].get('r_frame_rate'),int(probe[0].get('nb_read_frames',0)))!=(w,h,f'{fps}/1',n):raise ValueError(f'App demo {id} intermediate is not a matching FFV1 capture')
    source_info={'path':str(source.resolve()),'sha256':media_digest(source)}
    if source_info['sha256']!=read(cached/'cache-manifest.json')['artifacts']['intermediate']['sha256']:raise ValueError(f'App demo {id} intermediate differs from the verified cache')
   dest.parent.mkdir(parents=True,exist_ok=True)
   fd,tmpname=tempfile.mkstemp(prefix='.'+dest.stem+'-',suffix='.mp4',dir=dest.parent);os.close(fd);tmp=Path(tmpname)
   try:
    run('ffmpeg','-y','-v','error','-i',cached/'full/intermediate.mkv','-an','-c:v','libx264','-crf','18','-preset','fast','-threads','2','-pix_fmt','yuv420p' if w%2==0 and h%2==0 else 'yuv444p',tmp)
    assert count(tmp)==n,(id,count(tmp),n)
    os.replace(tmp,dest)
   finally:tmp.unlink(missing_ok=True)
   if row.get('publishAsset'):
    shutil.copyfile(dest,assets/(row['publishAsset']+'.mp4'))
    capture_tracks[row['publishAsset']]=track
    capture_sources[row['publishAsset']]=source_info
    capture_details[id]={'demo':row['demo'],'asset':row['publishAsset'],'movieSha256':sha(dest),'intermediateSha256':source_info['sha256'],'anchorsSha256':sha(cached/'full/anchors.json'),'appCommit':receipt.get('appCommit'),'packCommit':receipt.get('packCommit'),**({'patchAudit':receipt['patchAudit']} if 'patchAudit' in receipt else {})}
   if row.get('publishLastFrame'):run('ffmpeg','-y','-v','error','-i',dest,'-vf',f'select=eq(n\\,{n-1})','-frames:v','1','-threads','1',assets/(row['publishLastFrame']+'.png'))
   print('APP DEMO',id,'reused' if reused else 'captured',flush=True)
   return id
  s=read(root/row['spec']);assert round(s.get('duration',n/fps)*fps)==n
  if row.get('recipe')=='agent-reply':
   s=plan('reply',params={**s['params'],'width':w,'height':h,'fps':fps,'frames':n})[0];anchors[id]=s['anchor']
  if row.get('actorAnchorFrom'):s['params']['actor']['start']=anchors[row['actorAnchorFrom']]
  if engine=='continuous-sequence' and 'anchors' in s:raise ValueError('Sequence anchor tracks must come from an App demo capture')
  if engine=='continuous-sequence' and 'mediaSources' in s:raise ValueError('Sequence media sources must come from an App demo capture')
  if engine=='continuous-sequence' and 'graph' in s and any(claim['scene']==id for claim in m.get('proofClaims',[])):raise ValueError('Graph renderer cannot prove an App demo capture')
  if engine=='continuous-sequence' and 'graph' not in s:
   dependencies=set(row.get('dependsOn',[]));pending_deps=list(dependencies)
   while pending_deps:
    dep=pending_deps.pop()
    for ancestor in by[dep].get('dependsOn',[]):
     if ancestor not in dependencies:dependencies.add(ancestor);pending_deps.append(ancestor)
   allowed={by[dep].get('publishAsset') for dep in dependencies if by[dep]['engine']=='app-demo'}
   available={p['asset']:capture_tracks[p['asset']] for p in s['params']['panels'] if p.get('asset') in allowed and p.get('asset') in capture_tracks}
   if available:s['anchors']=available
   requested={panel['asset'] for panel in s['params']['panels'] if panel.get('kind')=='video' and panel.get('asset')}
   app_assets={by[dep].get('publishAsset') for dep in by if by[dep]['engine']=='app-demo' and by[dep].get('publishAsset')}
   if (requested & app_assets)-allowed:raise ValueError('App demo video requires a declared capture dependency')
   if (requested & allowed)-capture_sources.keys():raise ValueError('App demo intermediate is unavailable for a declared dependency')
   sources={asset:capture_sources[asset] for asset in requested & allowed}
   if sources:s['mediaSources']=sources
  specs[id]=s;write(path,s);print('RENDER',id,engine,n,flush=True)
  env={**os.environ,'ASTRID_VIDEO_MATERIAL_OPTIONS':json.dumps(materials[id])}
  is_sequence=engine=='continuous-sequence' and 'graph' not in s
  if 'graph' in s:
   run('python',P/'render_scene.py',path,dest,assets,env=env)
   assert count(dest)==n,(id,count(dest),n)
  elif is_sequence:
   dest.parent.mkdir(parents=True,exist_ok=True)
   fd,receipt_name=tempfile.mkstemp(prefix='.'+dest.stem+'-media-',suffix='.json',dir=dest.parent);os.close(fd);media_receipt=Path(receipt_name);media_receipt.unlink()
   try:
    run('python',P/'render_sequence.py',path,dest,assets,w,h,fps,media_receipt,env=env)
    assert count(dest)==n,(id,count(dest),n)
    inputs=read(media_receipt)
    for asset,info in s.get('mediaSources',{}).items():
     if asset in inputs and (inputs[asset]['path']!=info['path'] or inputs[asset]['sha256']!=info['sha256'] or inputs[asset]['kind']!='app-demo-intermediate'):raise ValueError(f'Sequence {id} consumed the wrong App demo source: {asset}')
    scene_inputs[id]=inputs
    os.replace(media_receipt,dest.with_suffix('.media.json'))
   finally:media_receipt.unlink(missing_ok=True)
  else:
   renderer={'living-composition':'render_composition.py','agent-at-work':'render_activity.py','timeline-assembly':'render_timeline.py'}[engine]
   run('python',P/renderer,path,dest,w,h,fps,assets,env=env)
   assert count(dest)==n,(id,count(dest),n)
  if row.get('entry'):
   e=row['entry'];k=e['frames'];src=e['from'];assert 1<k<n
   b=dict(width=w,height=h,fps=fps,frames=k,**{'from':endpoint(src,length(src)-1),'to':endpoint(id,k-1)},objects=e['objects'],enter=e['enter']);write(resolved/(id+'-boundary.json'),b)
   head=out/(id+'-entry.mp4');tail=out/(id+'-tail.mp4');render_boundary(b,assets,head);assert count(head)==k
   run('ffmpeg','-y','-v','error','-i',dest,'-vf',f'trim=start_frame={k},setpts=PTS-STARTPTS','-an','-c:v','libx264','-threads','2','-preset','fast','-crf','18','-pix_fmt','yuv420p',tail);assert count(tail)==n-k
   joined=out/(id+'-joined.mp4');run('ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',listing(out/(id+'-concat.txt'),[head,tail]),'-c','copy',joined);assert count(joined)==n;joined.replace(dest)
  if row.get('publishAsset'):shutil.copyfile(dest,assets/(row['publishAsset']+'.mp4'))
  if row.get('publishLastFrame'):run('ffmpeg','-y','-v','error','-i',dest,'-vf',f'select=eq(n\\,{n-1})','-frames:v','1','-threads','1',assets/(row['publishLastFrame']+'.png'))
  return id
 while pending:
  ready=[id for id in pending if set(by[id].get('dependsOn',[]))<=finished]
  if not ready:raise ValueError('Missing or cyclic render dependency')
  batch=[id for id in ready if not by[id].get('entry')]
  if batch:
   with ThreadPoolExecutor(max_workers=3) as pool:done=list(pool.map(render,batch))
  else:done=[render(ready[0])]
  finished.update(done);pending=[id for id in pending if id not in finished]
 claims=[]
 for claim in m.get('proofClaims',[]):
  if not isinstance(claim,dict) or set(claim)!={'capture','scene','claim'} or not isinstance(claim['claim'],str) or not claim['claim'].strip():raise ValueError('Invalid proof claim')
  source=claim['capture'];scene=claim['scene']
  if source not in capture_details or scene not in by or scene not in m['cut'] or source not in by[scene].get('dependsOn',[]) or by[scene]['engine']!='continuous-sequence':raise ValueError('Proof claim needs a dependent capture and cut scene')
  if capture_details[source]['asset'] not in [p.get('asset') for p in specs[scene]['params']['panels']]:raise ValueError('Proof claim capture is not displayed by its scene')
  asset=capture_details[source]['asset'];consumed=scene_inputs.get(scene,{}).get(asset)
  if not consumed or consumed['kind']!='app-demo-intermediate' or consumed['sha256']!=capture_details[source]['intermediateSha256']:raise ValueError('Proof claim capture was not consumed from its verified intermediate')
  claims.append({**claim,'captureDetails':capture_details[source],'consumedInput':consumed,'sceneSha256':sha(root/by[scene]['output'])})
 final=root/m['final'];audio=root/m['audio'];encode_project(listing(out/'project-concat.txt',[root/by[id]['output'] for id in m['cut']]),audio,final,fps,w,h);assert count(final)==m['frames']
 result=dict(frames=count(final),fps=fps,sha256=sha(final),audioSha256=sha(audio),scenes={id:sha(root/by[id]['output']) for id in by},nativeExport=False,manifestSha256=sha(manifest))
 if scene_inputs:result['mediaInputs']=scene_inputs
 if claims:result['proofClaims']=claims
 write_receipt(root/'render-receipt.json',result);print('FINAL',final,flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('manifest',type=Path);p.add_argument('--root',type=Path,required=True);a=p.parse_args()
 if not (P.parent/'astrid_video').is_dir():
  pack=P.parents[3]
  with tempfile.TemporaryDirectory(prefix='astrid-project-runner-') as temp:
   base=Path(temp);shutil.copytree(P,base/'preview',ignore=shutil.ignore_patterns('__pycache__','shared'))
   (base/'astrid_video').symlink_to(pack/'astrid_video',target_is_directory=True)
   sources=['shared/composition/handoff.ts','shared/sequence/model.ts','shared/timeline/model.ts','shared/activity/model.ts','shared/mink/model.ts','shared/media.ts','shared/composition/engine.ts','extensions/recipes.ts','shared/deck/living-motion.ts','shared/visuals.ts','rendering/elements/effects/pixel-arm-display/preset.ts']
   run('tsc','--target','es2020','--module','commonjs','--jsx','react-jsx','--rewriteRelativeImportExtensions','--strict','--rootDir',base/'astrid_video','--outDir',base/'preview',*[base/'astrid_video'/source for source in sources])
   env={**os.environ,'ASTRID_PACK_CHECKOUT':str(pack)}
   sp.run(['python',str(base/'preview/render_project.py'),str(a.manifest.resolve()),'--root',str(a.root.resolve())],check=True,env=env)
 else:render_project(a.root,a.manifest)
