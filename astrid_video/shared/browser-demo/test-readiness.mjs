/** Live mixed good/failed video proof and video-free fail-closed regression. */
import assert from 'node:assert/strict';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawn,spawnSync} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-readiness.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));
const destination=join(out,'fixtures','passing-shapes');await mkdir(join(out,'fixtures'),{recursive:true});
await cp(join(fixtures,'passing-shapes'),destination,{recursive:true,errorOnExist:true,force:false});
const definition=join(destination,'definition.ts');let source=await readFile(definition,'utf8');
const assets="assets:{[assetId]:{";
const clips="clips:[{id:'shapes',track:'film',label:'Passing shapes',clipType:'media',at:0,hold:duration,asset:assetId}]";
if(!source.includes(assets)||!source.includes(clips))throw Error('Unexpected Passing Shapes fixture structure');
source=source.replace(assets,"assets:{broken:{file:'/astrid/light-study/apd2-missing.mp4',filename:'missing.mp4',type:'video/mp4',duration,resolution},[assetId]:{").replace(clips,"clips:[{id:'shapes',track:'film',label:'Passing shapes',clipType:'media',at:0,hold:duration,asset:assetId},{id:'broken',track:'film',label:'Missing video',clipType:'media',at:0,hold:duration,asset:'broken'}]");
await writeFile(definition,source);
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const server=spawn('bash',[launcher,app,join(out,'serve'),'serve','--demo','passing-shapes'],{env:{...process.env,ASTRID_DEMO_FIXTURES:join(out,'fixtures')},detached:true,stdio:['ignore','pipe','pipe']});
let logs='';
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{try{process.kill(-server.pid,signal)}catch{}process.exit(signal==='SIGINT'?130:143)});let browser;
try {
 const url=await new Promise((done,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Demo server did not start')),120000);
  const collect=data=>{logs+=data.toString();const match=logs.match(/Astrid demo is available at (\S+)/);if(match){clearTimeout(timeout);done(match[1]);}};
  server.stdout.on('data',collect);server.stderr.on('data',collect);server.once('exit',code=>{clearTimeout(timeout);reject(Error(`Demo server exited ${code}`));});
 });
 const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
 browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();await page.goto(url+'&stepped=1');await page.waitForFunction(()=>window.__astridImportableDemo?.ready(),null,{timeout:120000});
 await page.waitForSelector('[data-preview-decoded-frame="true"]',{state:'attached',timeout:90000});
 await page.waitForSelector('[data-media-state="error"][data-clip-id="broken"]',{state:'attached',timeout:90000});
 const result=await page.evaluate(()=>{
  const api=window.__astridImportableDemo;
  return {ready:api.frameReady(0),empty:api.checkPresented([],[],0,[]),good:document.querySelectorAll('[data-preview-decoded-frame="true"]').length,failed:!!document.querySelector('[data-media-state="error"][data-clip-id="broken"]')};
 });
 assert.deepEqual(result,{ready:false,empty:false,good:1,failed:true});
 console.log('PASS: mixed good/failed media and video-free interval fail closed',JSON.stringify(result));
} finally {
 await browser?.close();
 await new Promise(done=>{if(server.exitCode!==null||server.signalCode!==null)return done();server.once('exit',done);try{process.kill(-server.pid,'SIGTERM')}catch{done()}});
 await writeFile(join(out,'server.log'),logs);
}

// An effect that invalidates the decoded marker after apply must be caught
// immediately before a screenshot is written.
const paintRoot=join(out,'paint-fixtures'),paintDemo=join(paintRoot,'passing-shapes');
await mkdir(paintRoot,{recursive:true});await cp(join(fixtures,'passing-shapes'),paintDemo,{recursive:true,errorOnExist:true,force:false});
await writeFile(join(paintDemo,'effects.tsx'),`export function paint(_mode:string,_actions:Record<string,number>,_frame:number,marker:Element|undefined){if(!marker)throw Error('Missing marker in test');marker.setAttribute('data-preview-presented-frame','999');}`);
const result=spawnSync('bash',[launcher,app,join(out,'paint-capture'),'smoke','--demo','passing-shapes'],{encoding:'utf8',maxBuffer:16*1024*1024,env:{...process.env,ASTRID_DEMO_FIXTURES:paintRoot,ASTRID_DEMO_STEPPED_CLOCK:'1'}});
const output=(result.stdout??'')+(result.stderr??'');await writeFile(join(out,'paint-capture.log'),output);await writeFile(join(out,'paint-exit.txt'),String(result.status)+'\n');
if(result.error)throw result.error;
assert.notEqual(result.status,0);
assert.match(output,/Playback frame mismatch at output 16: expected .* presented 999/);
console.log('PASS: marker changed during paint is rejected before screenshot',JSON.stringify({innerExit:result.status}));
