"""Concurrency and failure behavior of shared output helpers."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from unittest import TestCase, main
from unittest.mock import patch
import json, subprocess, tempfile
from PIL import Image
from encode import encode_frames, resolve_font_path, write_receipt

class SharedOutput(TestCase):
 def test_concurrent_receipts_use_independent_temporary_files(self):
  barrier=Barrier(2);original=json.dump
  def synchronized(value,stream,**kwargs):
   original(value,stream,**kwargs);stream.flush();barrier.wait(timeout=5)
  with tempfile.TemporaryDirectory() as directory:
   path=Path(directory)/'receipt.json'
   with patch('encode.json.dump',side_effect=synchronized),ThreadPoolExecutor(max_workers=2) as pool:
    list(pool.map(lambda value:write_receipt(path,{'value':value}),[1,2]))
   self.assertIn(json.loads(path.read_text())['value'],[1,2])
   self.assertEqual(list(Path(directory).glob('*.tmp')),[])
 def test_encoder_reaps_ffmpeg_when_frame_source_fails(self):
  class Input:
   def __init__(self):self.closed=False
   def write(self,_):pass
   def close(self):self.closed=True
  class Process:
   def __init__(self):self.stdin=Input();self.killed=False;self.waited=False
   def poll(self):return None
   def kill(self):self.killed=True
   def wait(self):self.waited=True;return -9
  process=Process()
  def frames():
   yield Image.new('RGB',(2,2))
   raise ValueError('frame source failed')
  with patch('encode.subprocess.Popen',return_value=process):
   with self.assertRaisesRegex(ValueError,'frame source failed'):encode_frames(frames(),'unused.mp4',2,2,24)
  self.assertTrue(process.stdin.closed and process.killed and process.waited)
 def test_fontconfig_falls_through_in_authored_order(self):
  expected=subprocess.check_output(['fc-match','-f','%{file}','serif'],text=True).strip()
  self.assertEqual(resolve_font_path('"no-such-font-astrid", serif'),expected)

if __name__=='__main__':main()
