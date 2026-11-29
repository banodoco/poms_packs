/** The capture document must never follow a redirect to a blocked origin. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const [appArg,fixturesArg,...extra]=process.argv.slice(2);if(!appArg||!fixturesArg||extra.length)throw Error('Usage: node test-redirect.mjs APP FIXTURES');
const [app,fixtures]=[appArg,fixturesArg].map(x=>resolve(x));let blockedRequests=0;
const blocked=createServer((_req,res)=>{blockedRequests++;res.end('blocked')});await new Promise(done=>blocked.listen(0,'127.0.0.1',done));
const upstream=createServer((_req,res)=>{res.writeHead(302,{location:`http://127.0.0.1:${blocked.address().port}/blocked`});res.end()});await new Promise(done=>upstream.listen(0,'127.0.0.1',done));
const out=await mkdtemp(join(tmpdir(),'apd2-redirect-'));
try{
 const capture=join(dirname(fileURLToPath(import.meta.url)),'capture.mjs');
 const child=spawn(process.execPath,['--experimental-strip-types',capture,app,join(fixtures,'passing-shapes'),out,'smoke'],{env:{...process.env,ASTRID_DEMO_STEPPED_CLOCK:'1',ASTRID_DEMO_URL:`http://127.0.0.1:${upstream.address().port}/start?demo=passing-shapes`},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 const status=await new Promise((done,reject)=>{child.once('error',reject);child.once('exit',done)});
 assert.notEqual(status,0);assert.match(output,/capture page redirect rejected \(302\)/);assert.equal(blockedRequests,0);
 const diagnostics=JSON.parse(await readFile(join(out,'diagnostics.json'),'utf8'));assert.equal(diagnostics.redirects[0].status,302);
 console.log(`PASS: redirect refused, blocked origin received ${blockedRequests} requests (inner exit ${status})`);
}finally{await new Promise(done=>upstream.close(done));await new Promise(done=>blocked.close(done));await rm(out,{recursive:true,force:true})}
