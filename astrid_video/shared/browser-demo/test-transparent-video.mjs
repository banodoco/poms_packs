/** Live readiness with a visible video, an opacity-zero clip, and an opacity-zero track. */
import assert from 'node:assert/strict';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-transparent-video.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));
const destination=join(out,'fixtures','passing-shapes');await mkdir(join(out,'fixtures'),{recursive:true});
await cp(join(fixtures,'passing-shapes'),destination,{recursive:true,errorOnExist:true,force:false});
const definition=join(destination,'definition.ts');let source=await readFile(definition,'utf8');
const tracks="tracks:[{id:'film',kind:'visual',label:'Film',scale:1,fit:'contain',opacity:1,blendMode:'normal'}]";
const clips="clips:[{id:'shapes',track:'film',label:'Passing shapes',clipType:'media',at:0,hold:duration,asset:assetId}]";
assert.ok(source.includes(tracks)&&source.includes(clips));
source=source.replace(tracks,"tracks:[{id:'film',kind:'visual',label:'Film',scale:1,fit:'contain',opacity:1,blendMode:'normal'},{id:'invisible-track',kind:'visual',label:'Transparent',opacity:0}]").replace(clips,"clips:[{id:'shapes',track:'film',label:'Passing shapes',clipType:'media',at:0,hold:duration,asset:assetId},{id:'transparent-clip',track:'film',clipType:'media',at:0,hold:duration,asset:assetId,opacity:0},{id:'transparent-track-clip',track:'invisible-track',clipType:'media',at:0,hold:duration,asset:assetId}]");
await writeFile(definition,source);
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const server=spawn('bash',[launcher,app,join(out,'serve'),'serve','--demo','passing-shapes'],{env:{...process.env,ASTRID_DEMO_FIXTURES:join(out,'fixtures')},detached:true,stdio:['ignore','pipe','pipe']});
let logs='',browser;
try {
 const url=await new Promise((done,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Demo server did not start')),120000);
  const collect=data=>{logs+=data.toString();const match=logs.match(/Astrid demo is available at (\S+)/);if(match){clearTimeout(timeout);done(match[1]);}};
  server.stdout.on('data',collect);server.stderr.on('data',collect);server.once('exit',code=>{clearTimeout(timeout);reject(Error(`Demo server exited ${code}`));});
 });
 const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
 browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();await page.goto(url+'&stepped=1');await page.waitForFunction(()=>window.__astridImportableDemo?.ready(),null,{timeout:120000});
 await page.waitForFunction(()=>document.querySelectorAll('[data-preview-decoded-frame="true"]').length>=3,null,{timeout:90000});
 const result=await page.evaluate(()=>{
  const markers=[...document.querySelectorAll('[data-preview-decoded-frame="true"]')];
  const visibility=markers.map(marker=>{let zero=false;for(let node=marker.parentElement;node;node=node.parentElement)if(Number(getComputedStyle(node).opacity)===0)zero=true;return zero?'transparent':'visible';});
  const visible=markers[visibility.indexOf('visible')];
  const parent=visible.parentElement;
  parent.parentElement.style.visibility='hidden';
  parent.style.visibility='visible';
  const wrapperVisibility=getComputedStyle(parent).visibility;
  const ancestorVisibility=getComputedStyle(parent.parentElement).visibility;
  const overriddenVisibility=window.__astridImportableDemo.frameReady(0);
  for(let i=0;i<markers.length;i++)if(visibility[i]==='transparent')markers[i].dataset.previewPresentedFrame='9999';
  const transparentCorrupted=window.__astridImportableDemo.frameReady(0);
  visible.dataset.previewPresentedFrame='9999';
  const visibleCorrupted=window.__astridImportableDemo.frameReady(0);
  return {visibility,wrapperVisibility,ancestorVisibility,overriddenVisibility,transparentCorrupted,visibleCorrupted};
 });
 assert.equal(result.wrapperVisibility,'visible');assert.equal(result.ancestorVisibility,'hidden');assert.equal(result.overriddenVisibility,true);assert.equal(result.transparentCorrupted,true);assert.equal(result.visibleCorrupted,false);assert.equal(result.visibility.filter(v=>v==='visible').length,1);assert.equal(result.visibility.filter(v=>v==='transparent').length,2);
 console.log('PASS: mixed visible, opacity-zero clip and opacity-zero track',JSON.stringify(result));
} finally {
 await browser?.close();
 await new Promise(done=>{if(server.exitCode!==null||server.signalCode!==null)return done();server.once('exit',done);try{process.kill(-server.pid,'SIGTERM')}catch{done()}});
 await writeFile(join(out,'server.log'),logs);
}
