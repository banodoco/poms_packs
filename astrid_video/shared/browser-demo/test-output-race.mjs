/** Concurrent stepped captures cannot both own or clean the same output. */
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,access,rm} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-output-race.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));await mkdir(out,{recursive:false});
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const launch=()=>{const child=spawn('bash',[launcher,app,out,'full','--demo','passing-shapes'],{env:{...process.env,ASTRID_DEMO_FIXTURES:fixtures,ASTRID_DEMO_STEPPED_CLOCK:'1'},detached:true,stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);return {child,done:new Promise((done,reject)=>{child.once('error',reject);child.once('exit',code=>done({code,output}))})}};
const a=launch();let b;
try{
 let claimed=false;for(let i=0;i<100;i++){try{await access(join(out,'.astrid-capture-lock'));claimed=true;break}catch{}await new Promise(done=>setTimeout(done,20))}assert.equal(claimed,true);
 await mkdir(join(out,'full'),{recursive:true});await writeFile(join(out,'full','other-user.mp4'),'preserve');
 b=launch();const loser=await b.done;assert.notEqual(loser.code,0);assert.match(loser.output,/fresh, empty output directory/);
 assert.equal(await readFile(join(out,'full','other-user.mp4'),'utf8'),'preserve');
 assert.equal(a.child.exitCode,null);process.kill(-a.child.pid,'SIGTERM');await a.done;
 assert.equal(await readFile(join(out,'full','other-user.mp4'),'utf8'),'preserve');
 let lockExists=true;try{await access(join(out,'.astrid-capture-lock'))}catch{lockExists=false}assert.equal(lockExists,false);
 console.log('PASS: one concurrent owner; losing run cannot clean output; unrelated file survives owner cleanup');
}finally{for(const entry of [a,b].filter(Boolean))if(entry.child.exitCode===null&&entry.child.signalCode===null)try{process.kill(-entry.child.pid,'SIGTERM')}catch{}await Promise.all([a.done,...(b?[b.done]:[])]);await rm(out,{recursive:true,force:true})}
