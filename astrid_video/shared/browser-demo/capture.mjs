import {existsSync} from 'node:fs';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {checkoutCommit,packRoot,loadDemo,createRegistry} from './plan.mjs';
import {compileBrowserDemo,sampleBrowserDemo,captureBrowserDemo,browserSnapshot} from '../scene/browser-demo.mjs';
const [appArg,definitionDir,outArg,mode='smoke']=process.argv.slice(2);
if(!appArg||!definitionDir||!outArg||!['smoke','full'].includes(mode))throw Error('Usage: capture.mjs APP DEMO_DIRECTORY OUTPUT smoke|full');
const [app,out]=[appArg,outArg].map(p=>resolve(p));
const appCommit=checkoutCommit(app);
const packCommit=checkoutCommit(packRoot);
const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
const demoUrl=new URL(process.env.ASTRID_DEMO_URL);
demoUrl.searchParams.delete('controls');
const demoId=demoUrl.searchParams.get('demo');
const definition=await loadDemo(definitionDir,demoId);
const project=compileBrowserDemo(definition,createRegistry(definition));
const interactionNames=new Set(project.beats.flatMap(beat=>beat.interaction?[beat.interaction]:[]));
let createInteractions;
if(interactionNames.size){
 const modulePath=resolve(definitionDir,'capture.mjs');
 if(!existsSync(modulePath))throw Error(`Demo ${demoId} declares interactions but has no capture module`);
 ({createInteractions}=await import(pathToFileURL(modulePath).href));
 if(typeof createInteractions!=='function')throw Error(`Demo ${demoId} capture module must export createInteractions`);
}
const chatVisible=demoUrl.searchParams.get('chat')!=='off';
const theme=demoUrl.searchParams.get('theme')==='light'?'light':'dark';
const origin=demoUrl.origin;
await mkdir(join(out,'frames'),{recursive:true});
const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER || 'chrome',headless:process.env.ASTRID_DEMO_HEADFUL!=='1',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:project.canvas,deviceScaleFactor:1,reducedMotion:'reduce'});
const errors=[],failed=[],runtimeRequests=[],externalRequests=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('response',r=>{if(r.status()>=400)failed.push({status:r.status(),url:r.url()});});
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.route('**/*',route=>{
 const u=new URL(route.request().url());
 if(u.origin===origin&&(/\/v1\/|\/runtime-config\/|\/api\//.test(u.pathname))){runtimeRequests.push(u.pathname);return route.abort();}
 if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol))return route.continue();
 externalRequests.push(u.href);return route.abort();
});
function assertIsolation(){
 if(runtimeRequests.length)throw Error('Unexpected Runtime requests: '+runtimeRequests.join(', '));
 if(externalRequests.length)throw Error('Unexpected off-origin requests: '+externalRequests.join(', '));
}
const call=(name,...args)=>page.evaluate(([n,a])=>window.__astridImportableDemo[n](...a),[name,args]);
const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const chat=page.getByRole('complementary',{name:'Task and chat pane'});
async function assertChat(){
 if(chatVisible){
  const composer=chat.getByRole('textbox');
  if(await composer.inputValue({timeout:10000})!=='')throw Error('The demo chat must keep an empty composer');
 }else if(await chat.isVisible())throw Error('The demo chat must stay hidden');
}
let interactions={},lastBeat='',lastFrame=-1;
const host={
 async apply(plan){
  const interaction=plan.beat.interaction?interactions[plan.beat.interaction]:undefined;
  if(lastBeat!==plan.beat.id){
   await call('focus',null);await call('clear');
   console.log('Entering',plan.beat.id,plan.sourceFrame);
   await call('view',plan.view);lastBeat=plan.beat.id;
   await assertChat();
   if(plan.view.focus.startsWith('lane.')){
    const selector=await call('anchorSelector',plan.view.focus);
    await page.locator(selector).first().scrollIntoViewIfNeeded({timeout:30000});
   }
   await interaction?.enter?.(plan);
  }
  if(await interaction?.beforeFrame?.(plan)===true)lastFrame=-1;
  if(lastFrame!==plan.sourceFrame){
   if(!await call('frameReady',plan.sourceFrame)||Math.abs(await call('currentTime')-plan.sourceTime)>.022)await call('seek',plan.sourceTime);
   lastFrame=plan.sourceFrame;
  }
  await page.waitForFunction(({frame,time})=>window.__astridImportableDemo.frameReady(frame)&&Math.abs(window.__astridImportableDemo.currentTime()-time)<.022,{frame:plan.sourceFrame,time:plan.sourceTime},{timeout:30000});
  await settle();
 },
 observe(plan){return call('observe',plan.view.focus,plan.sourceFrame);},
 async capture({plan,focus}){
  await call('paint',plan.view.preview,plan.actions,plan.sourceFrame);
  await call('focus',focus);await settle();
  await page.screenshot({path:join(out,'frames',String(plan.frame).padStart(5,'0')+'.jpg'),type:'jpeg',quality:92});
  if(plan.local===Math.floor(plan.beat.frames/2))await page.screenshot({path:join(out,plan.beat.id+'.png')});
 }
};
try{
 interactions=createInteractions?.({page,call,settle,project})??{};
 for(const name of interactionNames){
  const hook=Object.hasOwn(interactions,name)?interactions[name]:null;
  if(typeof hook?.enter!=='function'&&typeof hook?.beforeFrame!=='function'){
   throw Error(`Demo ${demoId} has no handler for interaction ${name}`);
  }
 }
 await page.goto(demoUrl.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__astridImportableDemo?.ready(),null,{timeout:120000});
 const mountedDemo=await page.evaluate(()=>window.__astridImportableDemo.demoId);
 if(mountedDemo!==demoId)throw Error(`Expected demo ${demoId}, got ${mountedDemo}`);
 await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,theme==='dark',{timeout:5000});
 await page.waitForFunction(()=>document.fonts.status==='loaded');
 if(mode==='smoke'){
  const observations=[];let identity=null;
  for(const beat of project.beats){
   const plan=sampleBrowserDemo(project,beat.start+Math.floor(beat.frames/2));
   await host.apply(plan);const observed=await host.observe(plan);browserSnapshot(project,plan,observed);
   const key=JSON.stringify([observed.workspace,observed.player]);if(identity===null)identity=key;else if(identity!==key)throw Error('Native player remounted');
   await host.capture({plan,focus:null});
   observations.push({beat:beat.id,frame:plan.frame,sourceFrame:plan.sourceFrame,anchors:observed.anchors});
   await writeFile(join(out,'smoke-progress.json'),JSON.stringify({demoId,identity,observations},null,2));
  }
  assertIsolation();
  await writeFile(join(out,'smoke-receipt.json'),JSON.stringify({demoId,appCommit,packCommit,chatVisible,theme,identity,observations},null,2));
 }else{
  const receipt=await captureBrowserDemo(project,host,{onFrame:r=>{if(r.frame%24===0)console.log('Captured',r.frame,r.beat);}});
  assertIsolation();
  await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,demoId,appCommit,packCommit,chatVisible,theme},null,2));
  await writeFile(join(out,'compiled-project.json'),JSON.stringify(project,null,2));
 }
}catch(error){await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure-body.txt'),await page.locator('body').innerText().catch(()=>''));throw error;}
finally{await writeFile(join(out,'diagnostics.json'),JSON.stringify({errors,failed,runtimeRequests,externalRequests},null,2));await browser.close();}
