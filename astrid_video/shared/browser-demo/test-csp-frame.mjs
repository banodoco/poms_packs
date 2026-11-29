/** A real existing CSP remains effective while its permitted worker can run. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const [appArg,fixturesArg,...extra]=process.argv.slice(2);if(!appArg||!fixturesArg||extra.length)throw Error('Usage: node test-csp-frame.mjs APP FIXTURES');
const [app,fixtures]=[appArg,fixturesArg].map(x=>resolve(x));let workerRequests=0;
const upstream=createServer((req,res)=>{
 if(req.url==='/worker.js'){workerRequests++;res.writeHead(200,{'content-type':'application/javascript'});res.end("postMessage('worker-ran')");return}
 res.writeHead(200,{'content-type':'text/html','content-security-policy':"script-src 'self' 'unsafe-inline'"});
 res.end(`<!doctype html><html class="dark"><script>
  document.addEventListener('securitypolicyviolation',()=>{window.__astridImportableDemo={ready:()=>true,demoId:'passing-shapes',playbackRate(){},preloadFrames(){return []},seek(){},frameReady(){return true}}});
  const worker=new Worker('/worker.js');worker.onmessage=()=>{console.error('original-worker-ran');try{eval('1')}catch(e){console.error('original-eval-blocked')}};
 </script></html>`);
});await new Promise(done=>upstream.listen(0,'127.0.0.1',done));
const out=await mkdtemp(join(tmpdir(),'apd2-original-csp-'));
try{
 const capture=join(dirname(fileURLToPath(import.meta.url)),'capture.mjs');
 const child=spawn(process.execPath,['--experimental-strip-types',capture,app,join(fixtures,'passing-shapes'),out,'smoke'],{env:{...process.env,ASTRID_DEMO_STEPPED_CLOCK:'1',ASTRID_DEMO_URL:`http://127.0.0.1:${upstream.address().port}/start?demo=passing-shapes`},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 const status=await new Promise((done,reject)=>{child.once('error',reject);child.once('exit',done)});
 assert.notEqual(status,0);assert.match(output,/Content Security Policy violation: script-src/);assert.equal(workerRequests,1);
 const diagnostics=JSON.parse(await readFile(join(out,'diagnostics.json'),'utf8'));assert.ok(diagnostics.policyViolations.some(v=>v.directive==='script-src'));assert.ok(diagnostics.errors.includes('original-worker-ran'));assert.ok(diagnostics.errors.includes('original-eval-blocked'));
 for(const filename of ['smoke-receipt.json','receipt.json','passing-shapes.mp4'])await assert.rejects(readFile(join(out,filename)),{code:'ENOENT'});
 console.log(`PASS: original CSP blocked eval, same-origin worker ran, no receipt/MP4 (inner exit ${status})`);
}finally{await new Promise(done=>upstream.close(done));await rm(out,{recursive:true,force:true})}
