import {existsSync} from 'node:fs';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {assertDisplayedAction} from './action-status.mjs';
import {checkoutCommit,packRoot,loadDemo,createRegistry,assertAppContract} from './plan.mjs';
import {compileBrowserDemo,sampleBrowserDemo,captureBrowserDemo,browserSnapshot,PLAYER_CLOCK_ORIGIN} from '../scene/browser-demo.mjs';
// Installed before document scripts. The sandbox owns its clock independently of the
// parent, including when an opaque frame is created after capture has paused.
export const WAITING_ACTION_LIMIT = 'A waiting action state is not supported by the first cue set; it needs an App presentation change.';
export const ANIMATION_CONTROL_LIMIT = 'Animations created by timers between sampled frames can start up to one frame late. An initially paused animation remains frozen if later played. Arbitrary animation controls during capture are not supported.';
export const SCRIPTED_CHAT_LIMIT = 'The conversation is scripted and director-authored; live assistant or tool outcomes were not reproduced. Real-App chat comparison unavailable (local Runtime chat returns 503 without external model activity).';
export function captureLimitsFor(kind,{scriptedChat=false}={}){
 const limits=['First-frame cover startup is intermittent: 0/10 failures in the controlled 959ff51 full-capture set; a prior failure was Preload readiness failed at source frame 10 with an opaque cover.', 'Stepped capture empirically rejects every child iframe, including opaque sandbox scenes; frame events and snapshot are not a guaranteed fence. The Lantern Valley stepped sandbox clock remains an open owner decision.', 'Frame identity and presented video checks apply to this capture and browser environment only.'];
 if(kind==='modern'&&scriptedChat)limits.push(SCRIPTED_CHAT_LIMIT);
 if(kind==='modern')limits.push(WAITING_ACTION_LIMIT, ANIMATION_CONTROL_LIMIT, 'Archives support one transcript source per asset; multiple sources are rejected.', 'frame-overlay and end-spanning-layer are rejected because their nested media lacks readiness markers.', 'Standalone slide-up, fade, fade-up, scale-in, slide-left and type-on animations are rejected because of App registry render errors.');
 return limits;
}
export function classifyPreloadError(error,frame){
 if(error?.name!=='TimeoutError')return error;
 const wrapped=new Error(`Preload readiness failed at source frame ${frame}`,{cause:error});wrapped.code='ASTRID_PRELOAD_TIMEOUT';return wrapped;
}
export const STEPPED_WALL_TIME = Date.UTC(2026,0,1,0,10,0);
export function installSteppedClock({origin,wall}) {
 const topFrame = window === window.top;
 let now = 0, base = 0, locked = !topFrame, nextId = 0, documentBirth;
 const nativeNow = performance.now.bind(performance);
 const nativeRaf = requestAnimationFrame.bind(window);
 const NativeDate = Date, epoch = wall;
 const timers = new Map(), rafs = new Map();
 const reportConsole = console.error.bind(console);
 // The public Playwright binding runs once for each new document, before its
 // scripts, and returns the capture time at which that document was created.
 const birthReady = !topFrame ? Promise.resolve().then(()=>{
  if(typeof window.__astridClockBirth !== 'function')throw Error('Stepped clock birth binding unavailable');
  return window.__astridClockBirth();
 }).then(value=>{documentBirth=value;}) : Promise.resolve();
 Object.defineProperty(performance, 'now', {configurable:true, value:()=>locked ? base + now : nativeNow()});
 if (!topFrame) {
  function ClockDate(...args) {
   if (!new.target) return new NativeDate(epoch + now).toString();
   const result=Reflect.construct(NativeDate,args.length ? args : [epoch + now],NativeDate);
   const prototype=typeof new.target.prototype === 'object' && new.target.prototype !== null ? new.target.prototype : NativeDate.prototype;
   Object.setPrototypeOf(result,prototype);
   return result;
  }
  Object.setPrototypeOf(ClockDate,NativeDate);
  ClockDate.prototype = NativeDate.prototype;
  Object.defineProperty(ClockDate,'name',{value:'Date',configurable:true});
  Object.defineProperty(ClockDate,'length',{value:7,configurable:true});
  Object.defineProperty(ClockDate,'now',{value:()=>Math.floor(epoch + now),writable:true,configurable:true});
  Object.defineProperty(window, 'Date', {configurable:true, writable:true, value:ClockDate});
  const schedule = (fn, delay, repeat, args) => {
   if (typeof fn !== 'function') {
    // Console is captured before document scripts and survives a frame's removal.
    // The binding is a second recorder-level notification; no source is evaluated.
    reportConsole('__astrid_unsupported_string_timer__');
    if (typeof window.__astridUnsupportedTimer === 'function') window.__astridUnsupportedTimer().catch(()=>{});
    throw new TypeError('String timer handlers are unsupported by stepped capture');
   }
   const id = ++nextId, interval = Math.max(repeat ? 1 : 0, Number(delay) || 0);
   timers.set(id, {fn, args, interval: repeat ? interval : 0, at:now + interval});
   return id;
  };
  window.setTimeout = (fn, delay, ...args) => schedule(fn, delay, false, args);
  window.setInterval = (fn, delay, ...args) => schedule(fn, delay, true, args);
  window.clearTimeout = window.clearInterval = id => timers.delete(id);
 }
 const controlledRaf = fn => {
  const id = ++nextId;
  rafs.set(id, fn);
  if (!locked) nativeRaf(t => {
   const callback = rafs.get(id);
   if (callback && !locked) { rafs.delete(id); callback.call(window,t); }
  });
  return id;
 };
 window.requestAnimationFrame = controlledRaf;
 window.cancelAnimationFrame = id => rafs.delete(id);
 window.__astridSteppedClock = {
  ready() { return birthReady; },
  lock() { if (!locked) { if (nativeNow() >= origin) throw Error('Stepped clock origin is not monotonic'); base = origin; locked = true; } },
  step(time, birth=0) {
   if (!topFrame) { documentBirth ??= birth; time = Math.max(0, time - documentBirth); }
   if (window.requestAnimationFrame !== controlledRaf || (locked && performance.now() !== base + now) || (!topFrame && Date.now() !== Math.floor(epoch + now))) throw Error('Stepped clock was replaced');
   if (!locked || !Number.isFinite(time) || time < now) throw Error('Invalid stepped clock time');
   let calls = 0;
   while (!topFrame) {
    let selected;
    for (const [id, timer] of timers) {
     if (timer.at <= time && (!selected || timer.at < selected[1].at || (timer.at === selected[1].at && id < selected[0]))) selected = [id, timer];
    }
    if (!selected) break;
    if (++calls > 10000) throw Error('Stepped clock timer loop');
    const [id, timer] = selected;
    now = timer.at;
    if (timer.interval) timer.at += timer.interval; else timers.delete(id);
    timer.fn.apply(window,timer.args);
   }
   now = time;
   const callbacks = [...rafs.keys()];
   for (const id of callbacks) {
    const callback=rafs.get(id);
    if (!callback) continue;
    rafs.delete(id);
    callback.call(window,base + now);
   }
  },
  time() { return now; },
 };
}

/** Retry only execution-context replacement during an in-flight navigation. */
async function evaluateLiveFrame(frame, callback, argument) {
 const deadline=Date.now()+5000;
 while(true){
  try{return await frame.evaluate(callback,argument());}
  catch(error){
   if(frame.isDetached())return;
   if(!/Execution context was destroyed|Cannot find context with specified id|Stepped clock not installed/.test(String(error)) || Date.now()>=deadline)throw error;
   await new Promise(done=>setTimeout(done,25));
  }
 }
}

export async function trackFrameBirths(page, currentTime) {
 const births=new WeakMap();
 await page.exposeBinding('__astridClockBirth',({frame})=>{
  const birth=currentTime();births.set(frame,birth);return birth;
 });
 return births;
}

export async function stepChildFrames(page,time,births) {
 for(const frame of page.frames().slice(1))await evaluateLiveFrame(frame,async ({time,birth})=>{if(!window.__astridSteppedClock)throw Error('Stepped clock not installed');await window.__astridSteppedClock.ready();window.__astridSteppedClock.step(time,birth)},()=>({time,birth:births.get(frame)??time}));
}

/** Freeze Chromium's native animation timeline during wall-time readiness waits. */
export async function freezeAnimationTimeline(protocol) {
 await protocol.send('Animation.enable');
 await protocol.send('Animation.setPlaybackRate',{playbackRate:0});
}

/** Pin CSS and Web Animations in every live frame, including same-origin frames. */
export async function pinAnimations(page, time, {preserveEpoch=false}={}) {
 for (const frame of page.frames()) await evaluateLiveFrame(frame, ({time,preserveEpoch}) => {
  // Each document has its own animation identities. A newly observed animation
  // starts at this film step; subsequent pins advance from that step.
  const epochs = preserveEpoch ? (window.__astridAnimationEpochs ??= new WeakMap()) : null;
  for (const animation of document.getAnimations()) {
   if (epochs && !epochs.has(animation)) epochs.set(animation,{
    time, initial: animation.playState === 'paused' || animation.playbackRate === 0 ? (animation.currentTime ?? 0) : 0,
    frozen: animation.playState === 'paused' || animation.playbackRate === 0, rate: animation.playbackRate,
   });
   const epoch = epochs?.get(animation);
   animation.pause(); animation.currentTime = epoch ? epoch.initial + (epoch.frozen ? 0 : (time-epoch.time)*epoch.rate) : time;
  }
 },()=>({time,preserveEpoch}));
}

async function legacyMain() {
const [appArg,definitionDir,outArg,mode='smoke']=process.argv.slice(2);
if(!appArg||!definitionDir||!outArg||!['smoke','full'].includes(mode))throw Error('Usage: capture.mjs APP DEMO_DIRECTORY OUTPUT smoke|full');
const [app,out]=[appArg,outArg].map(p=>resolve(p));
const appCommit=checkoutCommit(app);
assertAppContract(app,appCommit);
const packCommit=checkoutCommit(packRoot);
const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
const demoUrl=new URL(process.env.ASTRID_DEMO_URL);
demoUrl.searchParams.delete('controls');
const demoId=demoUrl.searchParams.get('demo');
const definition=await loadDemo(definitionDir,demoId);
if('poses' in definition)throw Error('Modern App demos require stepped capture');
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
const browser=await chromium.launch({...(process.env.ASTRID_DEMO_EXECUTABLE?{executablePath:process.env.ASTRID_DEMO_EXECUTABLE}:{channel:process.env.ASTRID_DEMO_BROWSER || 'chrome'}),headless:process.env.ASTRID_DEMO_HEADFUL!=='1',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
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
 const mounted=await page.evaluate(()=>({id:window.__astridImportableDemo.demoId,contract:window.__astridImportableDemo.contract,captureSupported:window.__astridImportableDemo.captureSupported?.() ?? null}));
 if(mounted.id!==demoId)throw Error(`Expected demo ${demoId}, got ${mounted.id}`);
 const methods=['ready','setView','applyPatch','play','pause','seek','selectClip','focus','currentTime'];
 if(mounted.contract&&(mounted.contract.version!==1||!methods.every(method=>mounted.contract.methods?.includes(method))))throw Error(`Unsupported App demo contract at ${appCommit}; requires App e895952e7e2b1b90701d8d50096c4bbc2ea474b8`);
 if(project.kind==='modern'&&!mounted.captureSupported)throw Error(`App ${appCommit} lacks modern demo capture observation or patch-audit capability; requires App 1d4e0fc5a2ae2a02630b15bca131a30663cf44fd or a later compatible merge`);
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
  await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,demoId,appCommit,packCommit,chatVisible,theme,captureMode:'legacy'},null,2));
  await writeFile(join(out,'compiled-project.json'),JSON.stringify(project,null,2));
 }
}catch(error){await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure-body.txt'),await page.locator('body').innerText().catch(()=>''));throw error;}
finally{await writeFile(join(out,'diagnostics.json'),JSON.stringify({errors,failed,runtimeRequests,externalRequests},null,2));await browser.close();}

}

async function main() {
 if (process.env.ASTRID_DEMO_STEPPED_CLOCK !== '1') return legacyMain();
const [appArg,definitionDir,outArg,mode='smoke']=process.argv.slice(2);
if(!appArg||!definitionDir||!outArg||!['smoke','full'].includes(mode))throw Error('Usage: capture.mjs APP DEMO_DIRECTORY OUTPUT smoke|full');
const [app,out]=[appArg,outArg].map(p=>resolve(p));
const appCommit=checkoutCommit(app);
assertAppContract(app,appCommit);
const packCommit=checkoutCommit(packRoot);
const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
const demoUrl=new URL(process.env.ASTRID_DEMO_URL);
demoUrl.searchParams.delete('controls');
demoUrl.searchParams.set('stepped','1');
const demoId=demoUrl.searchParams.get('demo');
const definition=await loadDemo(definitionDir,demoId);
const project={...compileBrowserDemo(definition,createRegistry(definition),{playerClock:true}),deviceScaleFactor:definition.deviceScaleFactor??2};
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
const captureLimits=captureLimitsFor(project.kind,{scriptedChat:Boolean(definition.chat)});
const audioPath=join(definitionDir,'capture-audio.json');
const audioFreeCapture=existsSync(audioPath)?JSON.parse(await readFile(audioPath,'utf8')):undefined;
const origin=demoUrl.origin;
await mkdir(join(out,'frames'),{recursive:true});
const browser=await chromium.launch({...(process.env.ASTRID_DEMO_EXECUTABLE?{executablePath:process.env.ASTRID_DEMO_EXECUTABLE}:{channel:process.env.ASTRID_DEMO_BROWSER || 'chrome'}),headless:process.env.ASTRID_DEMO_HEADFUL!=='1',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:project.canvas,deviceScaleFactor:project.deviceScaleFactor});
const page=await context.newPage();
// Reject all child browsing contexts: an opaque srcdoc can execute and vanish
// before any injected script or DOM inspection can report it. Subscribe before
// navigation and retain the protocol event even after the frame is removed.
let preloadFailure=null;
const frameEvents=[],policyViolations=[],redirects=[];
const protocol=await context.newCDPSession(page);
await protocol.send('Page.enable');
protocol.on('Page.frameAttached', event=>frameEvents.push(event.frameId));
await page.exposeBinding('__astridPolicyViolation', (_source, detail)=>policyViolations.push(detail));
await context.addInitScript(() => {
 document.addEventListener('securitypolicyviolation', event => {
  window.__astridPolicyViolation({directive:event.effectiveDirective,blockedURI:event.blockedURI}).catch(()=>{});
 }, true);
});
let lastOutput=0,currentStepTime=0;
const patchAudit=[],actionAudit=[];let actionStates=new Map();
const unsupportedCalls=[];
await page.exposeBinding('__astridUnsupportedTimer',({frame})=>{unsupportedCalls.push(frame.url());});
const frameBirth=await trackFrameBirths(page,()=>currentStepTime);
await page.clock.install({time:STEPPED_WALL_TIME-600000});
await context.addInitScript(installSteppedClock,{origin:PLAYER_CLOCK_ORIGIN,wall:STEPPED_WALL_TIME});
const errors=[],failed=[],runtimeRequests=[],externalRequests=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('response',r=>{if(r.status()>=400)failed.push({status:r.status(),url:r.url()});});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());if(m.text()==='__astrid_unsupported_string_timer__')unsupportedCalls.push('console');}});
await page.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.origin===origin&&(/\/v1\/|\/runtime-config\/|\/api\//.test(u.pathname))){runtimeRequests.push(u.pathname);return route.abort();}
 if(route.request().isNavigationRequest() && route.request().frame()===page.mainFrame() && u.origin===origin && u.pathname===demoUrl.pathname){
  const response=await route.fetch({maxRedirects:0});
  if(response.status()>=300 && response.status()<400){redirects.push({url:u.href,status:response.status()});return route.abort();}
  return route.fulfill({response});
 }
 if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol))return route.continue();
 externalRequests.push(u.href);return route.abort();
});
function assertIsolation(){
 if(frameEvents.length)throw Error(`Demo ${demoId}: unsupported scene with iframe (opaque sandbox srcdoc scenes are not supported by stepped capture)`);
 if(policyViolations.length)throw Error(`Demo ${demoId}: Content Security Policy violation: ${policyViolations.map(v=>v.directive).join(', ')}`);
 if(redirects.length)throw Error(`Demo ${demoId}: capture page redirect rejected (${redirects[0].status})`);
 if(unsupportedCalls.length)throw Error('Unsupported string timer handler attempted in a frame');
 if(runtimeRequests.length)throw Error('Unexpected Runtime requests: '+runtimeRequests.join(', '));
 if(externalRequests.length)throw Error('Unexpected off-origin requests: '+externalRequests.join(', '));
}
const assertNoUnsupported=async()=>{await page.evaluate(()=>undefined);assertIsolation();};
// Snapshot live frames before closing; event ordering remains an empirical limit.
const finishGuard=async()=>{const {frameTree}=await protocol.send('Page.getFrameTree');if(frameTree.childFrames?.length)throw Error(`Demo ${demoId}: unsupported scene with iframe`);await page.close();assertIsolation();};
const call=(name,...args)=>page.evaluate(([n,a])=>window.__astridImportableDemo[n](...a),[name,args]);
const settle=()=>new Promise(done=>setTimeout(done,100));
const chat=page.getByRole('complementary',{name:'Task and chat pane'});
async function assertChat(){
 if(chatVisible){
  const composer=chat.getByRole('textbox');
  if(await composer.inputValue({timeout:10000})!=='')throw Error('The demo chat must keep an empty composer');
 }else if(await chat.isVisible())throw Error('The demo chat must stay hidden');
}
let interactions={},lastBeat='',lastFrame=-1,epoch;
const advance=async frame=>{
 if(frame<lastOutput)throw Error('Capture cannot step backwards');
 const delta=Math.round(frame*1000/project.fps)-Math.round(lastOutput*1000/project.fps);
 currentStepTime=frame*1000/project.fps;
 if(delta)await page.clock.runFor(delta);
 await page.evaluate(time=>window.__astridSteppedClock.step(time),frame*1000/project.fps);
 await stepChildFrames(page,frame*1000/project.fps,frameBirth);
 await pinAnimations(page,frame*1000/project.fps,{preserveEpoch:project.kind==='modern'});
 lastOutput=frame;
};
const waitPresented=async plan=>{
 const deadline=Date.now()+5000;
 while(Date.now()<deadline){if(await call('frameReady',plan.sourceFrame))return;if(project.kind==='modern'&&plan.patch)await call('flushPreview');await settle();}
 const observed=await page.locator('[data-preview-decoded-frame]').evaluateAll(xs=>xs.map(x=>x.getAttribute('data-preview-presented-frame')));
 const player=project.kind==='modern'?await call('previewObservation'):null;
 if(project.kind==='modern'){const details=await page.evaluate(value=>window.__astridImportableDemo.readinessDetails?.(value),plan.sourceFrame).catch(()=>null);await writeFile(join(out,'frame-readiness-failure.json'),JSON.stringify(details,null,2));}
 throw Error(`Playback frame mismatch at output ${plan.frame}: expected ${plan.sourceFrame}, presented ${observed.join(', ')}${player?`, player ${player.frame}, delivery ${player.deliveredGeneration}/${player.generation}`:''}`);
};
const host={
 async apply(plan){
  if(project.kind==='modern'){
   await advance(plan.frame);
   if(lastBeat!==plan.beat.id&&plan.pose.pose){
    await call('focus',null);await call('clear');await call('view',plan.view);lastBeat=plan.beat.id;
   }
   await call('applyFrame',plan);
   if(plan.patch){await settle();await call('flushPreview');}
   for(const event of plan.playback.events){
    if(event.action==='seek')await call('seek',event.to);
    else await call(event.action);
   }
   // Let the App commit a patch/transport event on this same virtual step.
   await page.evaluate(time=>window.__astridSteppedClock.step(time),plan.frame*1000/project.fps);await settle();
   await page.evaluate(time=>window.__astridSteppedClock.step(time),plan.frame*1000/project.fps);await settle();
   if(chatVisible&&definition.chat){const value=await chat.getByRole('textbox').inputValue();if(value!==plan.draft)throw Error(`Chat composer mismatch at output ${plan.frame}`);}
   if(plan.pose.pose){try{await page.waitForFunction(key=>window.__astridImportableDemo.panelReady(key),plan.view.panel,{timeout:5000});}catch(error){throw Error(`Unavailable panel ${plan.view.panel} (${definition.panels[plan.view.panel]}) at output ${plan.frame}`,{cause:error});}}
   if(plan.pose.pose)for(const lane of plan.view.lanes){try{await page.waitForFunction(key=>window.__astridImportableDemo.laneReady(key),lane,{timeout:5000});}catch(error){throw Error(`Unavailable lane ${lane} (${definition.lanes?.[lane]?.kindId}) at output ${plan.frame}`,{cause:error});}}
   await waitPresented(plan);
   await pinAnimations(page,plan.frame*1000/project.fps,{preserveEpoch:true});
   lastFrame=plan.sourceFrame;return;
  }
  if(epoch)Object.assign(plan,sampleBrowserDemo(project,plan.frame,epoch));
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
  if(await interaction?.beforeFrame?.(plan)===true){
   await waitPresented(plan);
   const playing=await page.locator('button[aria-label="Pause"]').count();
   if(project.source.rate>0&&!playing)throw Error(`Native interaction stopped playback at output ${plan.frame}`);
   await page.evaluate(time=>window.__astridSteppedClock.step(time),lastOutput*1000/project.fps);await settle();
   await page.evaluate(time=>window.__astridSteppedClock.step(time),lastOutput*1000/project.fps);await settle();
   epoch={outputFrame:lastOutput,sourceFrame:plan.sourceFrame};
   console.log(`Playback re-anchor after authored interaction at output ${lastOutput}, source ${epoch.sourceFrame}`);
   Object.assign(plan,sampleBrowserDemo(project,plan.frame,epoch));
  }
  await advance(plan.frame);
  await waitPresented(plan);
  lastFrame=plan.sourceFrame;
  await settle();
 },
 async observe(plan){
  const observed=await call('observe',plan.view.focus,plan.sourceFrame);
  if(project.kind==='modern'){
   const events=await call('patchAudit');for(const event of events.slice(patchAudit.length))patchAudit.push({...event,frame:plan.frame});
   if(chatVisible&&definition.chat){
    const items=plan.conversation.filter(item=>item.kind==='tool_group');
    const labels=await chat.locator('[data-conversation-presentation="shared-v1"] button[aria-expanded][aria-controls][aria-describedby]').evaluateAll(buttons=>buttons.map(button=>{
     const status=document.getElementById(button.getAttribute('aria-describedby')??'');
     if(!status||!button.contains(status))throw Error('Missing conversation action status');
     for(let node=status;node;node=node.parentElement){const style=getComputedStyle(node);if(node.hidden||style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0)throw Error('Hidden conversation action status');}
     return `${button.getAttribute('aria-label')??''}${status.innerText}`;
    }));
    if(labels.length!==items.length)throw Error(`Conversation action count mismatch at output ${plan.frame}`);
    for(let index=0;index<items.length;index++){
     const item=items[index],text=labels[index],state=assertDisplayedAction(item,text,plan.frame);
     if(actionStates.get(item.key)!==state){actionStates.set(item.key,state);actionAudit.push({id:item.key,frame:plan.frame,state,display:text.trim()});}
    }
   }
   return observed;
  }
  const extra=await page.evaluate(({frame,keys})=>{
   const api=window.__astridImportableDemo,anchors={};
   for(const key of keys){try{Object.assign(anchors,api.observe(key,frame).anchors);}catch(error){if(!String(error).includes('Missing visible native anchor:'))throw error;}}
   for(const element of document.querySelectorAll('.clip-action[data-clip-id]')){
    let visible=true;for(let node=element;node;node=node.parentElement){const style=getComputedStyle(node);if(node.hidden||style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0){visible=false;break;}}
    if(!visible)continue;const rect=element.getBoundingClientRect(),scroller=element.closest('.timeline-canvas-edit-area'),limit=scroller?.getBoundingClientRect();
    const left=Math.max(0,rect.left,limit?.left??0),top=Math.max(0,rect.top,limit?.top??0),right=Math.min(innerWidth,rect.right,limit?.right??innerWidth),bottom=Math.min(innerHeight,rect.bottom,limit?.bottom??innerHeight);
    if(right>left&&bottom>top)anchors[`clip.${element.dataset.clipId}`]={x:left,y:top,width:right-left,height:bottom-top};
   }
   return anchors;
  },{frame:plan.sourceFrame,keys:['panel','preview',...Object.keys(definition.lanes??{}).map(key=>`lane.${key}`)]});
  return {...observed,anchors:{...observed.anchors,...extra}};
 },
 async capture({plan,focus}){
  await call('paint',plan.view.preview,plan.actions,plan.sourceFrame);
  await call('focus',focus);await settle();
  await waitPresented(plan);
  if(project.kind==='modern')await pinAnimations(page,plan.frame*1000/project.fps,{preserveEpoch:true});
  await assertNoUnsupported();
  await page.screenshot({path:join(out,'frames',String(plan.frame).padStart(5,'0')+'.png'),type:'png'});
  if(plan.local===Math.floor(plan.beat.frames/2)){await assertNoUnsupported();await page.screenshot({path:join(out,plan.beat.id+'.png')});}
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
 const mounted=await page.evaluate(()=>({id:window.__astridImportableDemo.demoId,contract:window.__astridImportableDemo.contract,captureSupported:window.__astridImportableDemo.captureSupported?.() ?? null}));
 if(mounted.id!==demoId)throw Error(`Expected demo ${demoId}, got ${mounted.id}`);
 const methods=['ready','setView','applyPatch','play','pause','seek','selectClip','focus','currentTime'];
 if(mounted.contract&&(mounted.contract.version!==1||!methods.every(method=>mounted.contract.methods?.includes(method))))throw Error(`Unsupported App demo contract at ${appCommit}; requires App e895952e7e2b1b90701d8d50096c4bbc2ea474b8`);
 if(project.kind==='modern'&&!mounted.captureSupported)throw Error(`App ${appCommit} lacks modern demo capture observation or patch-audit capability; requires App 1d4e0fc5a2ae2a02630b15bca131a30663cf44fd or a later compatible merge`);
 await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,theme==='dark',{timeout:5000});
 await page.waitForFunction(()=>document.fonts.status==='loaded');
 if(project.source.rate>0)await call('playbackRate',project.source.rate);
 async function waitPreload(frame){
  try{await page.waitForFunction(value=>window.__astridImportableDemo.frameReady(value),frame,{timeout:30000});}
  catch(error){const classified=classifyPreloadError(error,frame);if(classified.code==='ASTRID_PRELOAD_TIMEOUT'&&project.kind==='modern'){const details=await page.evaluate(value=>window.__astridImportableDemo.readinessDetails?.(value),frame).catch(()=>null);await writeFile(join(out,'preload-failure.json'),JSON.stringify(details,null,2));}throw classified;}
 }
 for(const frame of await call('preloadFrames')){
  await call('seek',frame/project.source.fps);
  await waitPreload(frame);
 }
 await call('seek',project.source.first/project.source.fps);
 await waitPreload(project.source.first);
 // Native CSS/WAAPI timelines otherwise run during the host's wall-time
 // readiness waits, allowing short animations to finish before observation.
 if(project.kind==='modern')await freezeAnimationTimeline(protocol);
 await page.clock.pauseAt(STEPPED_WALL_TIME);
 await page.evaluate(()=>window.__astridSteppedClock.lock());
 if(project.source.rate>0)await call('play');
 await page.evaluate(()=>window.__astridSteppedClock.step(0));await settle();
 await page.evaluate(()=>window.__astridSteppedClock.step(0));await settle();

 if(mode==='smoke'){
  const observations=[],frameAudit=[];let identity=null;
  for(let frame=0;frame<project.totalFrames;frame++){
   const plan=sampleBrowserDemo(project,frame),beat=plan.beat;
   await host.apply(plan);const observed=await host.observe(plan);
   if(!observed.ready || observed.sourceFrame!==plan.sourceFrame){
    const markers=await page.locator('[data-preview-decoded-frame]').evaluateAll(xs=>xs.map(x=>x.getAttribute('data-preview-presented-frame')));
    throw Error(`Playback observation mismatch at output ${frame}: expected ${plan.sourceFrame}, observed ${observed.sourceFrame}, presented ${markers.join(', ')}`);
   }
   browserSnapshot(project,plan,observed);
   if(project.kind==='modern')frameAudit.push({frame,sourceFrame:observed.sourceFrame,media:observed.media,delivery:observed.delivery});
   const key=JSON.stringify([observed.workspace,observed.player]);if(identity===null)identity=key;else if(identity!==key)throw Error('Native player remounted');
   if(plan.local!==Math.floor(beat.frames/2))continue;
   const focusBox=project.kind==='modern'&&plan.view.focus!=='none'?observed.anchors[plan.view.focus]:null;
   if(project.kind==='modern'&&plan.view.focus!=='none'&&!focusBox)throw Error(`Missing focus anchor ${plan.view.focus}`);
   await host.capture({plan,focus:focusBox?{box:focusBox,opacity:1}:null});
   observations.push({beat:beat.id,frame:plan.frame,sourceFrame:plan.sourceFrame,anchors:observed.anchors});
   await writeFile(join(out,'smoke-progress.json'),JSON.stringify({demoId,identity,observations},null,2));
  }
  await assertNoUnsupported();await finishGuard();
  await writeFile(join(out,process.env.ASTRID_DEMO_PENDING_RECEIPTS==='1'?'smoke-receipt.pending.json':'smoke-receipt.json'),JSON.stringify({demoId,appCommit,packCommit,chatVisible,theme,identity,observations,...(project.kind==='modern'?{frameAudit,patchAudit,actionAudit}:{}),captureLimits,...(audioFreeCapture?{audioFreeCapture}:{})},null,2));
 }else{
  const receipt=await captureBrowserDemo(project,host,{onFrame:r=>{if(r.frame%24===0)console.log('Captured',r.frame,r.beat);}});
  await assertNoUnsupported();await finishGuard();
  await writeFile(join(out,process.env.ASTRID_DEMO_PENDING_RECEIPTS==='1'?'receipt.pending.json':'receipt.json'),JSON.stringify({...receipt,...(project.kind==='modern'?{patchAudit,actionAudit}:{}),demoId,appCommit,packCommit,chatVisible,theme,captureLimits,captureMode:'stepped',...(audioFreeCapture?{audioFreeCapture}:{})},null,2));
  await writeFile(join(out,'compiled-project.json'),JSON.stringify(project,null,2));
 }
}catch(error){if(project.kind==='modern'){const events=await call('patchAudit').catch(()=>null);if(events)await writeFile(join(out,'patch-failure.json'),JSON.stringify({frame:lastOutput,events},null,2));}if(!unsupportedCalls.length && !frameEvents.length && !policyViolations.length)await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure-body.txt'),await page.locator('body').innerText().catch(()=>''));if(frameEvents.length)throw Error(`Demo ${demoId}: unsupported scene with iframe (opaque sandbox srcdoc scenes are not supported by stepped capture)`,{cause:error});if(policyViolations.length)throw Error(`Demo ${demoId}: Content Security Policy violation: ${policyViolations.map(v=>v.directive).join(', ')}`,{cause:error});if(redirects.length)throw Error(`Demo ${demoId}: capture page redirect rejected (${redirects[0].status})`,{cause:error});if(runtimeRequests.length||externalRequests.length||unsupportedCalls.length)throw Error(`Demo ${demoId}: isolation failure during capture`,{cause:error});if(project.kind==='modern'&&error?.code==='ASTRID_PRELOAD_TIMEOUT'&&/^Preload readiness failed at source frame [0-9]+$/.test(String(error?.message)))preloadFailure={stage:'preload',reason:'readiness-timeout',message:error.message};throw error;}
finally{await writeFile(join(out,'diagnostics.json'),JSON.stringify({errors,failed,runtimeRequests,externalRequests,unsupportedCalls,frameEvents,policyViolations,redirects},null,2));await browser.close();if(preloadFailure)await writeFile(join(out,'capture-failure.json'),JSON.stringify(preloadFailure));}

}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
