"""Exercise readiness with real HTTP responses and process liveness."""
import http.server
import subprocess
import threading
import time
import unittest
from pathlib import Path

SCRIPT=Path(__file__).with_name('wait-ready.sh')
class Server(http.server.ThreadingHTTPServer):
 daemon_threads=True
 def __init__(self,responses):
  self.responses=responses;self.calls=0
  super().__init__(('127.0.0.1',0),Handler)
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  self.server.calls+=1
  action=self.server.responses[min(self.server.calls-1,len(self.server.responses)-1)]
  if action=='hang':time.sleep(.5);return
  self.send_response(action);self.end_headers()
 def log_message(self,*args):pass
class ReadinessTest(unittest.TestCase):
 def run_probe(self,server,pid,attempts=3):
  return subprocess.run(['bash',str(SCRIPT),f'http://127.0.0.1:{server.server_port}/',str(pid),str(attempts),'.01','.1'],capture_output=True,text=True,timeout=5)
 def test_success_is_not_probed_again(self):
  server=Server([200,'hang']);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  try:
   result=self.run_probe(server,__import__('os').getpid());self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(server.calls,1)
  finally:server.shutdown();server.server_close()
 def test_transient_failure_then_success(self):
  server=Server([503,200]);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  try:
   result=self.run_probe(server,__import__('os').getpid());self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(server.calls,2)
  finally:server.shutdown();server.server_close()
 def test_never_ready_and_server_exit_fail_closed(self):
  server=Server([503]);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  try:
   result=self.run_probe(server,__import__('os').getpid(),2);self.assertNotEqual(result.returncode,0);self.assertIn('did not become ready',result.stderr);self.assertEqual(server.calls,2)
   process=subprocess.Popen(['true']);process.wait();result=self.run_probe(server,process.pid);self.assertNotEqual(result.returncode,0);self.assertIn('exited',result.stderr);self.assertEqual(server.calls,2)
  finally:server.shutdown();server.server_close()
if __name__=='__main__':unittest.main()
