import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {installSteppedClock,pinAnimations,trackFrameBirths,stepChildFrames,STEPPED_WALL_TIME} from './capture.mjs';
import {elapsedSourceFrames,PLAYER_CLOCK_ORIGIN} from '../scene/browser-demo.mjs';

const app = process.env.ASTRID_APP_CHECKOUT;
if (!app) throw Error('Set ASTRID_APP_CHECKOUT to the prepared App checkout');
const {chromium} = createRequire(join(resolve(app), 'package.json'))('@playwright/test');

test('pins CSS animations in the page and a same-origin frame while RAF follows the stepped clock', async () => {
 const browser = await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER || 'chrome',headless:true});
 try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await trackFrameBirths(page,()=>0);
  await page.clock.install({time:STEPPED_WALL_TIME-10000});
  await context.addInitScript(installSteppedClock,{origin:PLAYER_CLOCK_ORIGIN,wall:STEPPED_WALL_TIME});
  await page.goto('about:blank');
  await page.setContent(`<style>@keyframes move { from { opacity:0 } to { opacity:1 } } .key { animation:move 1s linear infinite } .transition { width:10px; transition:width 1s linear } .transition.on { width:100px }</style><div class="key"></div><div class="transition"></div><iframe srcdoc="<style>@keyframes spin {from {opacity:0} to {opacity:1}} div {animation:spin 1s linear infinite}</style><div></div>"></iframe>`);
  await page.clock.pauseAt(STEPPED_WALL_TIME);
  await page.evaluate(()=>{ window.__astridSteppedClock.lock(); window.__ticks = 0; const tick=()=>{window.__ticks++;requestAnimationFrame(tick)};requestAnimationFrame(tick); document.querySelector('.transition').classList.add('on'); });
  await page.clock.runFor(50);
  await page.evaluate(()=>window.__astridSteppedClock.step(50));
  await page.clock.runFor(50);
  await page.evaluate(()=>window.__astridSteppedClock.step(100));
  await pinAnimations(page,250);
  const values = await Promise.all(page.frames().map(frame=>frame.evaluate(()=>document.getAnimations().map(animation=>animation.currentTime))));
  assert.ok(values[0].length >= 2, 'transition and keyframes should both exist');
  assert.ok(values[1].length >= 1, 'iframe keyframes should exist');
  for (const time of values.flat()) assert.equal(time,250);
  assert.equal(await page.evaluate(()=>window.__ticks),2);
 } finally { await browser.close(); }
});

// The player subtracts its absolute start time before the floating-point floor.
test('the director matches the pinned player at exact boundaries for multiple clock origins', () => {
 const {calculateNextFrame} = createRequire(join(resolve(app),'package.json'))(join(resolve(app),'node_modules/@remotion/player/dist/cjs/calculate-next-frame.js'));
 for (const origin of [0, 4000, 4096, PLAYER_CLOCK_ORIGIN]) for (const [fps, outputFps, rate] of [[30,24,1.45],[24,24,.43],[30,24,.5],[30,30,1]]) {
  for (let frame=0;frame<728;frame++) {
   const time=(origin+frame*1000/outputFps)-origin;
   const {nextFrame}=calculateNextFrame({time,currentFrame:0,playbackSpeed:rate,fps,actualFirstFrame:0,actualLastFrame:100000,framesAdvanced:0,shouldLoop:false});
   assert.equal(elapsedSourceFrames(frame,outputFps,fps,rate,origin),nextFrame,`origin ${origin}, output frame ${frame}`);
  }
 }
});

test('an authored seek starts an elapsed-time epoch in the player calculation', () => {
 const {calculateNextFrame} = createRequire(join(resolve(app),'package.json'))(join(resolve(app),'node_modules/@remotion/player/dist/cjs/calculate-next-frame.js'));
 for(const anchor of [1,16,71,72]) for(let frame=anchor;frame<anchor+60;frame++){
  const elapsed=(PLAYER_CLOCK_ORIGIN+frame*1000/24)-(PLAYER_CLOCK_ORIGIN+anchor*1000/24);
  const expected=calculateNextFrame({time:elapsed,currentFrame:31,playbackSpeed:.43,fps:24,actualFirstFrame:0,actualLastFrame:100000,framesAdvanced:0,shouldLoop:false}).nextFrame;
  assert.equal(31+elapsedSourceFrames(frame,24,24,.43,PLAYER_CLOCK_ORIGIN,anchor),expected,`anchor ${anchor}, frame ${frame}`);
 }
});

test('a child mounted at elapsed 3000ms starts its timers at document birth', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER || 'chrome',headless:true});
 try {
  const context=await browser.newContext();const page=await context.newPage();
  let birth=0;await trackFrameBirths(page,()=>birth);
  await page.clock.install({time:STEPPED_WALL_TIME-10000});await context.addInitScript(installSteppedClock,{origin:PLAYER_CLOCK_ORIGIN,wall:STEPPED_WALL_TIME});
  await page.goto('about:blank');await page.clock.pauseAt(STEPPED_WALL_TIME);
  birth=3000;await page.evaluate(()=>{window.__astridSteppedClock.lock();window.__astridSteppedClock.step(3000);const f=document.createElement('iframe');f.srcdoc='<script>window.ticks=0;window.rafTicks=0;setInterval(()=>window.ticks++,100);function tick(){window.rafTicks++;requestAnimationFrame(tick)}requestAnimationFrame(tick)<\/script>';document.body.append(f)});
  const f=page.frames()[1];await f.waitForFunction(()=>typeof window.ticks==='number');
  await f.evaluate(async()=>{await window.__astridSteppedClock.ready();window.__astridSteppedClock.step(3042,3000)});
  assert.deepEqual(await f.evaluate(()=>({time:performance.now(),ticks:window.ticks,rafTicks:window.rafTicks})),{time:42,ticks:0,rafTicks:1});
  await f.evaluate(()=>window.__astridSteppedClock.step(3100,3000));
  assert.deepEqual(await f.evaluate(()=>({time:performance.now(),ticks:window.ticks,rafTicks:window.rafTicks})),{time:100,ticks:1,rafTicks:2});
 } finally {await browser.close()}
});

test('player-clock extent uses the same boundary as player-clock sampling', async () => {
 const {compileBrowserDemo}=await import('../scene/browser-demo.mjs');
 const project={fps:24,canvas:{width:1,height:1},workspace:{id:'x'},source:{id:'x',binding:'x',fps:30,first:1,last:261,rate:1.45},views:{v:{layout:'dock',panel:'p',preview:'standard',lanes:[],focus:'none'}},beats:[{id:'x',view:'v',frames:145,move:0}]};
 const registry={panels:['p'],previews:['standard'],layouts:['dock'],lanes:[],anchors:[],actions:{}};
 assert.doesNotThrow(()=>compileBrowserDemo(project,registry));
 assert.throws(()=>compileBrowserDemo(project,registry,{playerClock:true}),/extent/);
});

test('production birth tracking handles RAF-time mount and navigation before its first step', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
 try {
  const context=await browser.newContext();const page=await context.newPage();
  let target=0;const births=await trackFrameBirths(page,()=>target);
  await page.clock.install({time:STEPPED_WALL_TIME-10000});await context.addInitScript(installSteppedClock,{origin:PLAYER_CLOCK_ORIGIN,wall:STEPPED_WALL_TIME});
  await page.goto('about:blank');await page.clock.pauseAt(STEPPED_WALL_TIME);
  await page.evaluate(()=>{window.__astridSteppedClock.lock();requestAnimationFrame(()=>{const f=document.createElement('iframe');f.srcdoc='<script>window.ticks=0;setInterval(()=>window.ticks++,100)<\/script>';document.body.append(f)})});
  const attached=page.waitForEvent('frameattached');target=3000;await page.clock.runFor(3000);await page.evaluate(()=>window.__astridSteppedClock.step(3000));const frame=await attached;
  await frame.waitForFunction(()=>typeof window.ticks==='number');
  await frame.evaluate(()=>{window.__token='same-document';return window.__astridSteppedClock.ready()});assert.equal(births.get(frame),3000);
  const navigated=page.waitForEvent('framenavigated',f=>f===frame);target=3010;await frame.evaluate(()=>{location.hash='before-first-step'});await navigated;assert.equal(await frame.evaluate(()=>window.__token),'same-document');assert.equal(births.get(frame),3000);
  target=3042;await stepChildFrames(page,target,births);
  assert.deepEqual(await frame.evaluate(()=>({age:performance.now(),wall:Date.now(),ticks:window.ticks})),{age:42,wall:STEPPED_WALL_TIME+42,ticks:0});
  target=3100;await stepChildFrames(page,target,births);
  assert.deepEqual(await frame.evaluate(()=>({age:performance.now(),wall:Date.now(),ticks:window.ticks})),{age:100,wall:STEPPED_WALL_TIME+100,ticks:1});
 } finally {await browser.close()}
});

test('fixed parent wall time is independent of startup wall delay', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
 try {
  const times=[];
  for(const delay of [0,100]){
   const context=await browser.newContext();const page=await context.newPage();await page.clock.install({time:STEPPED_WALL_TIME-10000});
   await new Promise(done=>setTimeout(done,delay));await page.goto('about:blank');await page.clock.pauseAt(STEPPED_WALL_TIME);times.push(await page.evaluate(()=>Date.now()));await context.close();
  }
  assert.deepEqual(times,[STEPPED_WALL_TIME,STEPPED_WALL_TIME]);
 } finally {await browser.close()}
});

test('opaque child preserves Date, callback receivers and same-frame RAF cancellation; string timers fail safely under CSP', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
 try {
  const context=await browser.newContext();const page=await context.newPage();let time=0;
  const births=await trackFrameBirths(page,()=>time);
  await page.clock.install({time:STEPPED_WALL_TIME-10000});await context.addInitScript(installSteppedClock,{origin:PLAYER_CLOCK_ORIGIN,wall:STEPPED_WALL_TIME});
  await page.goto('data:text/html,<html><body>parent</body></html>');await page.clock.pauseAt(STEPPED_WALL_TIME);
  const [frame]=await Promise.all([page.waitForEvent('frameattached'),page.evaluate(()=>{const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');f.srcdoc='<html><head></head><body></body></html>';document.body.append(f)})]);
  await frame.waitForFunction(()=>!!window.__astridSteppedClock);await frame.evaluate(()=>window.__astridSteppedClock.ready());
  const initial=await frame.evaluate(()=>{
   let permissiveError='';try{setTimeout('window.__unsafeBeforePolicy=true',0)}catch(e){permissiveError=String(e)}
   const meta=document.createElement('meta');meta.httpEquiv='Content-Security-Policy';meta.content="script-src 'unsafe-inline'; require-trusted-types-for 'script'";document.head.append(meta);
   const constructed=new Date(),explicit=new Date(0),year=new Date(2001,0,1).getFullYear();
   class DerivedDate extends Date {}
   const d=new DerivedDate(0);let stringError='';try{setTimeout('window.__unsafeExecuted=true',0)}catch(e){stringError=String(e)}
   window.__events=[];window.__args=[];
   setTimeout(function(a){'use strict';window.__events.push(this===window?'timer-window':'timer-wrong');window.__args.push(a)},50,'argument');
   setInterval(function(){'use strict';window.__events.push(this===window?'interval-window':'interval-wrong')},50);
   let canceled;requestAnimationFrame(function(){'use strict';window.__events.push(this===window?'raf-window':'raf-wrong');cancelAnimationFrame(canceled);requestAnimationFrame(()=>window.__events.push('next-raf'))});
   canceled=requestAnimationFrame(()=>window.__events.push('canceled-raf'));
   requestAnimationFrame(()=>window.__events.push('other-raf'));
   return {permissiveError,callable:Date()===constructed.toString(),now:Date.now(),constructed:constructed.getTime(),explicit:explicit.getTime(),year,derived:d instanceof DerivedDate&&d instanceof Date,parse:Date.parse('1970-01-01T00:00:00.000Z'),utc:Date.UTC(1970,0,1),stringError};
  });
  assert.deepEqual(initial,{permissiveError:'TypeError: String timer handlers are unsupported by stepped capture',callable:true,now:STEPPED_WALL_TIME,constructed:STEPPED_WALL_TIME,explicit:0,year:2001,derived:true,parse:0,utc:0,stringError:'TypeError: String timer handlers are unsupported by stepped capture'});
  time=50;await stepChildFrames(page,time,births);
  assert.deepEqual(await frame.evaluate(()=>({events:window.__events,args:window.__args,unsafe:window.__unsafeExecuted??false,unsafeBeforePolicy:window.__unsafeBeforePolicy??false})),{events:['timer-window','interval-window','raf-window','other-raf'],args:['argument'],unsafe:false,unsafeBeforePolicy:false});
  time=100;await stepChildFrames(page,time,births);
  assert.deepEqual(await frame.evaluate(()=>window.__events),['timer-window','interval-window','raf-window','other-raf','interval-window','next-raf']);
 } finally {await browser.close()}
});

test('modern animation pins preserve the film step where late keyframes and transitions appear', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
 try {
  for(let run=0;run<3;run++){
   const page=await browser.newPage();
   await page.setContent(`<style>@keyframes fade {from {opacity:0} to {opacity:1}} .key.on {animation:fade 300ms linear both} .transition {opacity:0;transition:opacity 300ms linear} .transition.on {opacity:1}</style><div class="key"></div><div class="transition"></div>`);
   await pinAnimations(page,2000,{preserveEpoch:true});
   await page.evaluate(()=>{const transition=document.querySelector('.transition');getComputedStyle(transition).opacity;document.querySelector('.key').classList.add('on');transition.classList.add('on');getComputedStyle(transition).opacity;});
   const sample=async time=>{
    await pinAnimations(page,time,{preserveEpoch:true});
    return page.evaluate(()=>[...document.querySelectorAll('.key,.transition')].map(element=>Number(getComputedStyle(element).opacity)));
   };
   for(const [time,expected] of [[2000,0],[2042,0.14],[2300,1]]){
    const values=await sample(time);
    for(const value of values)assert.ok(Math.abs(value-expected)<0.01,`run ${run} at ${time}: ${values}`);
   }
   await page.close();
  }
 } finally {await browser.close()}
});

test('modern animation pins keep paused CSS and positioned rate-zero Web Animations frozen', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
 try {
  const page=await browser.newPage();
  await page.setContent(`<style>@keyframes fade {from {opacity:0} to {opacity:1}} .paused {animation:fade 300ms linear both paused}</style><div class="paused"></div><div class="zero"></div>`);
  await page.evaluate(()=>{const a=document.querySelector('.zero').animate([{opacity:0},{opacity:1}],{duration:300,fill:'both'});a.playbackRate=0;a.currentTime=120;});
  for(const time of [2000,2042,2300]){
   await pinAnimations(page,time,{preserveEpoch:true});
   const values=await page.evaluate(()=>[...document.querySelectorAll('.paused,.zero')].map(element=>Number(getComputedStyle(element).opacity)));
   assert.ok(Math.abs(values[0])<0.001 && Math.abs(values[1]-.4)<0.001,`at ${time}: ${values}`);
  }
 } finally {await browser.close()}
});

test('modern pins freeze a no-fill transition during the host UI settling waits', async () => {
 const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
 try {
  for(let run=0;run<2;run++){
   const page=await browser.newPage();
   const protocol=await page.context().newCDPSession(page);
   await page.clock.install({time:STEPPED_WALL_TIME-10000});
   await page.context().addInitScript(installSteppedClock,{origin:PLAYER_CLOCK_ORIGIN,wall:STEPPED_WALL_TIME});
   await page.goto('about:blank');
   await page.setContent(`<style>.box {width:100px;transition:width 200ms linear} .box.on {width:300px}</style><div class="box"></div>`);
   await protocol.send('Animation.enable');await protocol.send('Animation.setPlaybackRate',{playbackRate:0});
   await page.clock.pauseAt(STEPPED_WALL_TIME);await page.evaluate(()=>{window.__astridSteppedClock.lock();window.__astridSteppedClock.step(2000)});
   await pinAnimations(page,2000,{preserveEpoch:true});
   await page.evaluate(()=>{const box=document.querySelector('.box');getComputedStyle(box).width;box.classList.add('on')});
   await page.evaluate(()=>window.__astridSteppedClock.step(2000));await new Promise(done=>setTimeout(done,100));
   await page.evaluate(()=>window.__astridSteppedClock.step(2000));await new Promise(done=>setTimeout(done,100));
   for(const [time,expected] of [[2000,100],[2042,142],[2200,300]]){
    await pinAnimations(page,time,{preserveEpoch:true});
    const width=await page.locator('.box').evaluate(element=>parseFloat(getComputedStyle(element).width));
    assert.ok(Math.abs(width-expected)<1,`run ${run}, time ${time}: ${width}`);
   }
   await page.close();
  }
 } finally {await browser.close()}
});
