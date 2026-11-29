"""Cache sidecar and receipt integrity checks for App demo reuse."""
import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from app_demo import capture_environment, digest_file, verify_cache

class AppDemoCacheTest(unittest.TestCase):
 def make_cache(self,root):
  (root/'full').mkdir();(root/'smoke').mkdir();identity={'appCommit':'a','packCommit':'p'}
  outputs={'intermediate':'intermediate.mkv','storyboard':'storyboard.png','timing':'timing-summary.json','anchors':'anchors.json'}
  receipt={'appCommit':'a','packCommit':'p','outputs':outputs};(root/'full/receipt.json').write_text(json.dumps(receipt))
  paths={'movie':'full/demo.mp4',**{role:'full/'+name for role,name in outputs.items()},'ffprobe':'full/ffprobe.json','compiled':'full/compiled-project.json','smokeReceipt':'smoke/smoke-receipt.json'}
  artifacts={}
  for role,name in paths.items():
   path=root/name;path.write_text(role);artifacts[role]={'name':name,'sha256':digest_file(path)}
  manifest={'key':'k','identity':identity,'movie':'demo.mp4','receiptSha256':digest_file(root/'full/receipt.json'),'artifacts':artifacts}
  (root/'cache-manifest.json').write_text(json.dumps(manifest));return identity,manifest
 def test_required_artifacts_and_receipt_are_verified(self):
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp);identity,manifest=self.make_cache(root);verify_cache(root,'k',identity)
   target=root/'full/anchors.json';target.write_text('changed')
   with self.assertRaisesRegex(ValueError,'sidecar mismatch'):verify_cache(root,'k',identity)
   target.unlink()
   with self.assertRaisesRegex(ValueError,'sidecar mismatch'):verify_cache(root,'k',identity)
   target.write_text('anchors');(root/'full/receipt.json').write_text('{}')
   with self.assertRaises(ValueError):verify_cache(root,'k',identity)
 def test_external_source_cannot_share_bundled_cache(self):
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp);bundled=root/'vendor/astrid-browser';(bundled/'astrid').mkdir(parents=True)
   with patch.dict('os.environ',{'ASTRID_CHECKOUT':str(bundled),'ASTRID_PUBLIC_CHECKOUT':str(bundled)},clear=True):
    self.assertEqual(capture_environment(root)['ASTRID_PUBLIC_CHECKOUT'],str(bundled))
   with patch.dict('os.environ',{'ASTRID_PUBLIC_CHECKOUT':str(root/'elsewhere')},clear=True):
    with self.assertRaisesRegex(ValueError,'bundled'):capture_environment(root)
 def test_role_alias_is_rejected(self):
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp);identity,manifest=self.make_cache(root);manifest['artifacts']['anchors']=manifest['artifacts']['timing'];(root/'cache-manifest.json').write_text(json.dumps(manifest))
   with self.assertRaisesRegex(ValueError,'Invalid'):verify_cache(root,'k',identity)

class CoverRetryTest(unittest.TestCase):
 def failure(self,root,*,wrong=False,phase='smoke'):
  (root/phase).mkdir(parents=True,exist_ok=True)
  data={'frame':10,'ready':False,'nonCoverReady':not wrong,'observed':{'frame':10,'lastFrameEvent':10,'generation':2,'deliveredGeneration':2},'activeVideos':[{'id':'a','src':'http://local/video'}],'allVideoSources':['http://local/video'],'coverOpacity':'1','covers':[{'opacity':'1'}],'nodes':[{'tag':'SPAN','src':'http://local/video','decoded':'true','presented':'10'}]}
  (root/phase/'preload-failure.json').write_text(json.dumps(data));(root/phase/'capture-failure.json').write_text(json.dumps({'stage':'preload','reason':'readiness-timeout','message':'Preload readiness failed at source frame 10'}));(root/phase/'diagnostics.json').write_text(json.dumps({k:[] for k in ('failed','runtimeRequests','externalRequests','unsupportedCalls','frameEvents','policyViolations','redirects','errors')}))
 def test_clean_retry_and_receipt(self):
  from unittest.mock import patch
  from types import SimpleNamespace
  from app_demo import run_capture_with_cover_retry
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);work=root/'first';work.mkdir();calls=[]
   def run(args,env):
    out=Path(args[2]);calls.append(out)
    if len(calls)==1:self.failure(out);return SimpleNamespace(returncode=1,args=args)
    for rel in ('smoke/smoke-receipt.json','full/receipt.json'):
     path=out/rel;path.parent.mkdir(exist_ok=True);path.write_text('{}')
    return SimpleNamespace(returncode=0,args=args)
   with patch('app_demo.subprocess.run',side_effect=run):result,reason=run_capture_with_cover_retry(root,work,root,'demo',root,{})
   self.assertEqual(len(calls),2);self.assertFalse(work.exists());self.assertTrue(reason);self.assertEqual(json.loads((result/'full/receipt.json').read_text())['captureRetry'],reason)
 def test_full_capture_preload_can_retry(self):
  from app_demo import cover_timeout_eligible
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);self.failure(root,phase='full');self.assertTrue(cover_timeout_eligible(root))
   (root/'smoke').mkdir();(root/'smoke/smoke-receipt.json').write_text('{}');self.assertFalse(cover_timeout_eligible(root))
 def test_partial_cover_stale_or_ambiguous_markers_are_not_eligible(self):
  from app_demo import cover_timeout_eligible
  for fault in ('partial','stale','secondary','duplicate','delivery'):
   with self.subTest(fault=fault),tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);self.failure(root);path=root/'smoke/preload-failure.json';data=json.loads(path.read_text())
    if fault=='partial':data['coverOpacity']='0.5'
    elif fault=='stale':data['nodes'][0]['presented']='9'
    elif fault=='secondary':data['nodes'].append({'tag':'SPAN','src':'http://local/other','decoded':'true','presented':'9'})
    elif fault=='duplicate':data['allVideoSources'].append(data['activeVideos'][0]['src'])
    else:data['observed']['generation']=3
    path.write_text(json.dumps(data));self.assertFalse(cover_timeout_eligible(root))
 def test_second_cover_failure_is_not_retried_again(self):
  from unittest.mock import patch
  from types import SimpleNamespace
  import subprocess
  from app_demo import run_capture_with_cover_retry
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);work=root/'first';work.mkdir();calls=[]
   def run(args,env):
    out=Path(args[2]);calls.append(out);self.failure(out,phase='full');return SimpleNamespace(returncode=1,args=args)
   with patch('app_demo.subprocess.run',side_effect=run),self.assertRaises(subprocess.CalledProcessError):run_capture_with_cover_retry(root,work,root,'demo',root,{})
   self.assertEqual(len(calls),2);self.assertFalse(any(root.rglob('*.mp4')));self.assertFalse(any(root.rglob('receipt.json')))
 def test_noncover_or_isolation_failure_never_retries(self):
  from unittest.mock import patch
  from types import SimpleNamespace
  import subprocess
  from app_demo import run_capture_with_cover_retry
  for failure in ('noncover','csp','unclassified'):
   with self.subTest(failure=failure),tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);work=root/'first';work.mkdir();calls=[]
    def run(args,env):
     calls.append(args);self.failure(work,wrong=failure=='noncover')
     if failure=='csp':(work/'smoke/diagnostics.json').write_text(json.dumps({'policyViolations':['script-src']}))
     if failure=='unclassified':(work/'smoke/capture-failure.json').unlink()
     return SimpleNamespace(returncode=1,args=args)
    with patch('app_demo.subprocess.run',side_effect=run),self.assertRaises(subprocess.CalledProcessError):run_capture_with_cover_retry(root,work,root,'demo',root,{})
    self.assertEqual(len(calls),1)

if __name__=='__main__':unittest.main()
