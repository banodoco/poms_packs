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
if __name__=='__main__':unittest.main()
