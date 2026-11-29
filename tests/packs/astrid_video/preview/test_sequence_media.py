"""Verify capture overrides really feed decoded lossless frames to the renderer."""
import json, subprocess, tempfile, unittest
from pathlib import Path
import numpy as np
from sequence_media import SequenceMedia,digest

class SequenceMediaTest(unittest.TestCase):
 def test_verified_lossless_source_and_regular_asset(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);source=root/'source.mkv';ordinary=root/'ordinary.mp4'
   subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc=size=321x181:rate=5:duration=1','-c:v','ffv1','-pix_fmt','bgr0',str(source)],check=True)
   subprocess.run(['ffmpeg','-v','error','-i',str(source),'-c:v','libx264','-pix_fmt','yuv444p',str(ordinary)],check=True)
   expected=digest(source);media=SequenceMedia(root,{'capture':{'path':str(source),'sha256':expected}})
   image=media.source('capture','video').get(2)
   raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(source),'-vf','select=eq(n\\,2)','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'])
   self.assertEqual(image.size,(321,181));self.assertTrue(np.array_equal(np.asarray(image),np.frombuffer(raw,dtype=np.uint8).reshape((181,321,3))))
   self.assertEqual(media.source('ordinary','video').get(0).size,(321,181))
   inputs=media.verify();self.assertEqual(inputs['capture'],{'path':str(source),'sha256':expected,'kind':'app-demo-intermediate'});self.assertEqual(inputs['ordinary']['kind'],'asset')
   bad=SequenceMedia(root,{'capture':{'path':str(source),'sha256':'bad'}})
   with self.assertRaisesRegex(ValueError,'digest mismatch'):bad.source('capture','video')
   with source.open('ab') as file:file.write(b'changed')
   with self.assertRaisesRegex(ValueError,'changed during render'):media.verify()
if __name__=='__main__':unittest.main()
