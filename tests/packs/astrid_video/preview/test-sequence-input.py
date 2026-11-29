"""Public descriptor and project-runner trust boundary for App anchors."""
import json, os, sys, tempfile, types
from pathlib import Path
import jsonschema, yaml
here=Path(__file__).resolve().parent
root=here.parent/'astrid_video'
descriptor=yaml.safe_load((root/'rendering/elements/effects/continuous-sequence/element.yaml').read_text())
params=json.loads((here/'examples/app-demo-zoom/sequence.json').read_text())['params']
assert (here/'examples/app-demo-zoom/fixtures/passing-shapes/definition.ts').read_bytes()==(root/'shared/browser-demo/examples/passing-shapes/definition.ts').read_bytes()
jsonschema.validate(params,descriptor['schema'])
invalid={**params,'camera':[{'at':0,'target':'app:bad name','easing':'settle'}]}
assert list(jsonschema.Draft202012Validator(descriptor['schema']).iter_errors(invalid))
# Import the actual runner while stubbing unrelated render dependencies; it must
# reject a forged track before invoking a renderer, even without captured assets.
sys.modules['render_scene']=types.SimpleNamespace(plan=None,render_boundary=None)
sys.modules['encode']=types.SimpleNamespace(encode_project=None,write_receipt=None)
sys.modules['app_demo']=types.SimpleNamespace(capture_cached=None)
import render_project as runner
render_project=runner.render_project
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp)
 (root/'scene.json').write_text(json.dumps({'duration':1,'params':params,'anchors':{'capture':{'width':1,'height':1,'fps':24,'frames':[]}}}))
 (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[{'id':'scene','engine':'continuous-sequence','spec':'scene.json','output':'output/scene.mp4','startFrame':0,'endFrame':24}],'cut':['scene'],'audio':'assets/audio.wav','final':'output/final.mp4'}))
 try: render_project(root,root/'manifest.json')
 except ValueError as error: assert 'must come from an App demo capture' in str(error)
 else: raise AssertionError('forged App anchor track accepted')
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp)
 (root/'scene.json').write_text(json.dumps({'duration':1,'params':params,'mediaSources':{'capture':{'path':'forged','sha256':'fake'}}}))
 (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[{'id':'scene','engine':'continuous-sequence','spec':'scene.json','output':'output/scene.mp4','startFrame':0,'endFrame':24}],'cut':['scene'],'audio':'unused','final':'unused'}))
 try: render_project(root,root/'manifest.json')
 except ValueError as error: assert 'media sources must come from an App demo capture' in str(error)
 else: raise AssertionError('forged media source accepted')
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp)
 row={'id':'a','engine':'continuous-sequence','spec':'unused','output':'output/a.mp4','startFrame':0,'endFrame':24,'publishAsset':'capture'}
 other={**row,'id':'b','output':'output/b.mp4'}
 (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[row,other],'cut':['a'],'audio':'unused','final':'unused'}))
 try: render_project(root,root/'manifest.json')
 except ValueError as error: assert 'Duplicate published asset' in str(error)
 else: raise AssertionError('duplicate asset publishers accepted')
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp);capture=root/'capture/full';capture.mkdir(parents=True)
 (capture/'compiled-project.json').write_text(json.dumps({'canvas':{'width':1600,'height':900},'fps':24,'totalFrames':24}))
 (capture/'anchors.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':[{'frame':0,'anchors':{}}]}))
 row={'id':'demo','engine':'app-demo','demo':'demo','fixtures':'fixtures','output':'output/demo.mp4','startFrame':0,'endFrame':24,'publishAsset':'capture'}
 (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[row],'cut':['demo'],'audio':'unused','final':'unused'}))
 runner.capture_cached=lambda *args:(capture.parent,{},False)
 os.environ['ASTRID_APP_CHECKOUT']='unused'
 try: render_project(root,root/'manifest.json')
 except ValueError as error: assert 'Incomplete or mismatched App demo anchor track' in str(error)
 else: raise AssertionError('truncated capture track accepted')
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp);(root/'final.mp4').write_bytes(b'prior film');(root/'render-receipt.json').write_text('prior receipt')
 row={'id':'scene','engine':'continuous-sequence','spec':'unused','output':'output/scene.mp4','startFrame':0,'endFrame':24}
 (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[row],'cut':['scene'],'audio':'unused','final':'final.mp4','proofClaims':[{'capture':'missing','scene':'scene','claim':'wrong'}]}))
 try: render_project(root,root/'manifest.json')
 except ValueError as error: assert 'Proof claim needs' in str(error)
 else: raise AssertionError('invalid proof claim accepted')
 assert (root/'final.mp4').read_bytes()==b'prior film' and (root/'render-receipt.json').read_text()=='prior receipt'
# A graph dispatch never uses sequence media evidence, fresh or stale.
old_run,old_count,old_encode,old_receipt=runner.run,runner.count,runner.encode_project,runner.write_receipt
try:
 runner.run=lambda *args,**kw:Path(args[3]).write_bytes(b'scene')
 runner.count=lambda path:24
 runner.encode_project=lambda listing,audio,final,*args:Path(final).write_bytes(b'final')
 runner.write_receipt=lambda path,data:Path(path).write_text(json.dumps(data))
 for stale in (False,True):
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp);(root/'output').mkdir();(root/'audio').write_bytes(b'audio')
   sidecar=root/'output/scene.media.json'
   if stale:sidecar.write_text('{"old":{"sha256":"stale"}}')
   (root/'scene.json').write_text(json.dumps({'duration':1,'graph':{'kind':'ordinary'}}))
   row={'id':'scene','engine':'continuous-sequence','spec':'scene.json','output':'output/scene.mp4','startFrame':0,'endFrame':24}
   (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[row],'cut':['scene'],'audio':'audio','final':'output/final.mp4'}))
   render_project(root,root/'manifest.json')
   assert 'mediaInputs' not in json.loads((root/'render-receipt.json').read_text())
   assert sidecar.exists()==stale
   if stale:assert sidecar.read_text()=='{"old":{"sha256":"stale"}}'
 # Sequence failure to write its unique receipt cannot reuse an old sidecar.
 with tempfile.TemporaryDirectory() as temp:
  root=Path(temp);(root/'output').mkdir();sidecar=root/'output/scene.media.json';sidecar.write_text('{"old":{"sha256":"stale"}}')
  (root/'scene.json').write_text(json.dumps({'duration':1,'params':params}))
  row={'id':'scene','engine':'continuous-sequence','spec':'scene.json','output':'output/scene.mp4','startFrame':0,'endFrame':24}
  (root/'manifest.json').write_text(json.dumps({'width':1600,'height':900,'fps':24,'frames':24,'renderOrder':[row],'cut':['scene'],'audio':'unused','final':'unused'}))
  try:render_project(root,root/'manifest.json')
  except FileNotFoundError:pass
  else:raise AssertionError('stale sequence media receipt accepted')
  assert sidecar.read_text()=='{"old":{"sha256":"stale"}}'
finally:runner.run,runner.count,runner.encode_project,runner.write_receipt=old_run,old_count,old_encode,old_receipt
print('PASS: public schema, capture provenance and invalid proof claim refusal')
