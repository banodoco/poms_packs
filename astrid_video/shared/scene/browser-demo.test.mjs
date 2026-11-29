import {captureLimitsFor,WAITING_ACTION_LIMIT,SCRIPTED_CHAT_LIMIT,ANIMATION_CONTROL_LIMIT} from '../browser-demo/capture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileTimeline,timelineFrame} from '../timeline/model.ts';
import {compileBrowserDemo,compileModernBrowserDemo,sampleModernBrowserDemo,compileLegacyBrowserDemo,compileBrowserPlayback,sampleBrowserPlayback,compileBrowserPoses,sampleBrowserPoses,sampleBrowserTimeline,sampleBrowserDemo,browserSnapshot,browserFocus,captureBrowserDemo} from './browser-demo.mjs';
const box={x:10,y:20,width:40,height:30},other={x:50,y:20,width:40,height:30};
const registry={panels:['inspector'],previews:['standard'],layouts:['normal'],lanes:[],anchors:['panel'],actions:{'panel.value':{default:0,min:0,max:1}}};
const project={fps:24,canvas:{width:100,height:100},workspace:{id:'fixture'},source:{id:'clip',binding:'fixture.mp4',fps:30,first:10,last:100,rate:.5},views:{wide:{layout:'normal',panel:'inspector',preview:'standard',lanes:[],focus:'none'},panel:{layout:'normal',panel:'inspector',preview:'standard',lanes:[],focus:'panel'}},beats:[{id:'intro',view:'wide',frames:3,move:0},{id:'panel',view:'panel',frames:5,move:2,actions:[{target:'panel.value',from:0,to:1,start:1,end:3}]},{id:'outro',view:'wide',frames:3,move:2}]};
const compiled=()=>compileBrowserDemo(project,registry);
test('pure sampling, exact boundary and independent source clock',()=>{const p=compiled();assert.equal(p.totalFrames,11);assert.equal(sampleBrowserDemo(p,3).local,0);assert.equal(sampleBrowserDemo(p,5).actions['panel.value'],.5);assert.equal(sampleBrowserDemo(p,10).sourceFrame,16);assert.deepEqual(sampleBrowserDemo(p,5),sampleBrowserDemo(p,5));assert.throws(()=>sampleBrowserDemo(p,11),/outside/);});
test('invalid module, action, source extent are rejected',()=>{assert.throws(()=>compileBrowserDemo({...project,source:{...project.source,last:11}},registry),/extent/);assert.throws(()=>compileBrowserDemo({...project,views:{...project.views,panel:{...project.views.panel,panel:'fake'}}},registry),/module/);assert.throws(()=>compileBrowserDemo(project,{...registry,actions:{}}),/action/);});
test('moving focus comes only from measured endpoints',()=>{assert.deepEqual(browserFocus({progress:.5},box,other),{box:{...box,x:30},opacity:1});assert.deepEqual(browserFocus({progress:0},null,box),{box,opacity:0});assert.deepEqual(browserFocus({progress:1},box,null),{box,opacity:0});});
function host(override=()=>({})){const captured=[];return {captured,apply:async()=>{},observe:async p=>({sourceFrame:p.sourceFrame,ready:true,workspace:'w',player:'p',anchors:{'player.media':box,...(p.view.focus==='none'?{}:{panel:other})},...override(p)}),capture:async x=>captured.push(x)};}
test('one live host, complete frame inventory, no remounts',async()=>{const h=host();const result=await captureBrowserDemo(compiled(),h);assert.equal(result.frames,11);assert.equal(h.captured.length,11);assert.equal(h.captured[3].focus.opacity,0);assert.equal(h.captured[5].focus.opacity,1);assert.equal(h.captured[10].focus.opacity,0);});
test('capture refuses wrong frame, missing anchor, remount or unreadiness',async()=>{for(const [override,error] of [[p=>p.frame===4?{sourceFrame:1}:{},/frame mismatch/],[p=>p.frame===4?{anchors:{'player.media':box}}:{},/Missing focus/],[p=>p.frame===4?{player:'new'}:{},/remounted/],[p=>p.frame===4?{ready:false}:{},/readiness/]]){const h=host(override);await assert.rejects(captureBrowserDemo(compiled(),h),error);assert.equal(h.captured.length,4);}});

const poseRegistry={panels:['inspector'],layouts:['dock','compact'],lanes:['words'],anchors:['panel','preview','lane.words']};
const poseScript={fps:10,duration:5,poses:[{at:0,name:'wide',layout:'dock',panel:'inspector',lanes:[]},{at:2,name:'words',layout:'compact',panel:'inspector',lanes:['words'],transition:{duration:1}}],accents:[{at:2,target:'lane.words',effect:'spotlight',duration:1}]};
test('modern poses use arrival-based transitions and deterministic spotlight intervals',()=>{
 const script=compileBrowserPoses(poseScript,poseRegistry);
 assert.equal(script.frames,50);
 assert.equal(sampleBrowserPoses(script,9).pose.name,'wide');
 assert.equal(sampleBrowserPoses(script,10).progress,0);
 assert.equal(sampleBrowserPoses(script,15).progress,.5);
 assert.equal(sampleBrowserPoses(script,20).progress,1);
 assert.equal(sampleBrowserPoses(script,19).accents.length,0);
 assert.equal(sampleBrowserPoses(script,20).accents[0].target,'lane.words');
 assert.equal(sampleBrowserPoses(script,30).accents.length,0);
 assert.deepEqual(sampleBrowserPoses(script,15),sampleBrowserPoses(script,15));
 assert.throws(()=>sampleBrowserPoses(script,50),/outside/);
});
test('rejects invalid poses, accents, unknown keys and references',()=>{
 const edit=(fn)=>{const input=structuredClone(poseScript);fn(input);return input;};
 for(const input of [
  edit(p=>p.poses[0].surprise=true),edit(p=>p.poses[1].transition.extra=true),
  edit(p=>p.accents[0].extra=true),edit(p=>p.poses[1].panel='missing'),
  edit(p=>p.poses[1].layout='missing'),edit(p=>p.poses[1].lanes=['missing']),
  edit(p=>p.poses[1].lanes=['words','words']),edit(p=>p.accents[0].target='missing'),
  edit(p=>p.accents[0].effect='unknown'),edit(p=>p.accents[0].duration=0),
  edit(p=>p.accents[0].duration=4),edit(p=>p.poses[1].at=5),
  edit(p=>p.poses[1].at=0),
  edit(p=>p.poses[1].transition.duration=-1),
 ]) assert.throws(()=>compileBrowserPoses(input,poseRegistry),undefined,JSON.stringify(input));
 const overlap=edit(p=>p.poses.push({at:2.5,layout:'dock',panel:'inspector',lanes:[],transition:{duration:1}}));
 assert.throws(()=>compileBrowserPoses(overlap,poseRegistry),/overlaps/);
});
test('legacy adapter preserves views, beats and sampling',()=>{
 const direct=compileLegacyBrowserDemo(project,registry),adapted=compileBrowserDemo(project,registry);
 assert.deepEqual(direct,adapted);
 for(let frame=0;frame<adapted.totalFrames;frame++)assert.deepEqual(sampleBrowserDemo(adapted,frame),sampleBrowserDemo(direct,frame));
});
test('timeline intent uses eased source times and the App workspace grid',()=>{
 const model=compileTimeline({timelineDuration:10,tracks:[{id:'v',label:'Video'}],clips:[{id:'a',track:'v',at:0,duration:2,label:'Before',kind:'video',asset:'old',initiallyDocked:true}],assemblySeconds:1,travelSeconds:.5,revisions:[{at:2,duration:1,clips:[{id:'a',at:1,duration:1,asset:'new',label:'After'}]},{at:4,duration:1,clips:[{id:'a',at:0}]}]},'assemble',1280,720,24,168);
 const sample=frame=>sampleBrowserTimeline(model,frame,24);
 const expected=[[49,0],[50,0],[51,.0417],[54,.1667],[60,.5],[72,1]];
 for(const [frame,at] of expected)assert.equal(sample(frame).clips[0].at,at);
 assert.equal(sample(60).clips[0].asset,'old');
 assert.equal(sample(71).clips[0].label,'Before');
 assert.equal(sample(72).clips[0].asset,'new');
 assert.equal(sample(72).clips[0].label,'After');
 assert.deepEqual(sample(60),sample(60));
 assert.equal(sample(49).id,sample(50).id);
 assert.notEqual(sample(48).id,sample(120).id);
 assert.equal(sample(120).clips[0].at,0);
 assert.throws(()=>sampleBrowserTimeline(model,168,24),/Invalid/);
});
test('timeline build-up exposes clips in the compiled model order',()=>{
 const model=compileTimeline({timelineDuration:10,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'A',kind:'label'},{id:'b',track:'v',at:4,duration:1,label:'B',kind:'label'}],assemblySeconds:2,travelSeconds:.5,buildUp:{initial:['b'],order:['a']}},'assemble',1280,720,24,120);
 assert.deepEqual(sampleBrowserTimeline(model,0,24).clips.map(c=>c.id),['b']);
 assert.deepEqual(sampleBrowserTimeline(model,12,24).clips.map(c=>c.id),['a','b']);
 const derived=compileTimeline({timelineDuration:10,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'A',kind:'label'},{id:'b',track:'v',at:4,duration:1,label:'B',kind:'label'}],assemblySeconds:2,travelSeconds:.5,buildUp:{}},'assemble',1280,720,24,120);
 assert.deepEqual(sampleBrowserTimeline(derived,0,24).clips.map(c=>c.id),[]);
 assert.deepEqual(sampleBrowserTimeline(derived,12,24).clips.map(c=>c.id),['a']);
 assert.deepEqual(sampleBrowserTimeline(derived,48,24).clips.map(c=>c.id),['a','b']);
});

test('transport schedules play, pause and explicit seek epochs deterministically',()=>{
 const clock=compileBrowserPlayback({fps:24,frames:120,sourceFps:30,sourceFrames:300,events:[{at:0,action:'play'},{at:1,action:'pause'},{at:2,action:'seek',to:4},{at:2,action:'play'},{at:3,action:'pause'}]});
 assert.equal(sampleBrowserPlayback(clock,24).sourceFrame,29);
 assert.equal(sampleBrowserPlayback(clock,47).sourceFrame,29);
 assert.equal(sampleBrowserPlayback(clock,48).sourceFrame,120);
 assert.equal(sampleBrowserPlayback(clock,72).sourceFrame,149);
 assert.equal(sampleBrowserPlayback(clock,90).playing,false);
 assert.deepEqual(sampleBrowserPlayback(clock,60),sampleBrowserPlayback(clock,60));
 for(const events of [[{at:0,action:'play',to:1}],[{at:5,action:'pause'}],[{at:1,action:'seek'}],[{at:0,action:'seek',to:10}],[{at:2,action:'play'},{at:1,action:'pause'}],[{at:0,action:'jump'}]])assert.throws(()=>compileBrowserPlayback({fps:24,frames:120,sourceFps:30,sourceFrames:300,events}));
});
test('plateaus share identity, revisiting a state after departure gets a fresh identity',()=>{
 const model=compileTimeline({timelineDuration:10,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'A',kind:'label',initiallyDocked:true},{id:'b',track:'v',at:4.02,duration:1,label:'B',kind:'label',initiallyDocked:true}],assemblySeconds:1,travelSeconds:.5,revisions:[{at:2,duration:1,clips:[{id:'a',at:1}]},{at:4,duration:1,clips:[{id:'a',at:0}]}]},'assemble',1280,720,24,168);
 const sample=frame=>sampleBrowserTimeline(model,frame,24);
 assert.equal(sample(47).id,sample(48).id);
 assert.equal(sample(95).id,sample(96).id);
 assert.deepEqual(sample(0).clips,sample(120).clips);
 assert.notEqual(sample(0).id,sample(120).id);
 assert.equal(sample(60).clips.find(c=>c.id==='b').at,4.02);
});
test('revision completion agrees with timeline model at tolerance boundary',()=>{
 const model=compileTimeline({timelineDuration:5,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'Old',kind:'video',asset:'old',initiallyDocked:true}],assemblySeconds:.3,travelSeconds:.1,revisions:[{at:.98000005,duration:.02,clips:[{id:'a',asset:'new',label:'New'}]}]},'assemble',1280,720,100,200);
 for(const frame of [99,100,101]){
  const visual=timelineFrame(model,frame).blocks[0],directed=sampleBrowserTimeline(model,frame,100).clips[0];
  assert.equal(directed.asset,visual.asset);assert.equal(directed.label,visual.label);
 }
});
test('pose timing uses Living Composition defaults and rejects unsampled cues',()=>{
 const script=compileBrowserPoses({fps:10,duration:5,poses:[{at:2,layout:'dock',panel:'inspector',lanes:[]}]},poseRegistry);
 assert.equal(script.poses[0].start,12);assert.equal(sampleBrowserPoses(script,11).pose,null);
 assert.equal(sampleBrowserPoses(script,12).progress,0);
 assert.throws(()=>compileBrowserPoses({fps:10,duration:5,poses:[{at:4.94,layout:'dock',panel:'inspector',lanes:[]}]},poseRegistry),/time/);
});
test('playback dwells on the last frame and replays from zero after EOF',()=>{
 const clock=compileBrowserPlayback({fps:10,frames:50,sourceFps:10,sourceFrames:4,events:[{at:0,action:'play'},{at:1,action:'play'}]});
 assert.deepEqual([sampleBrowserPlayback(clock,3).sourceFrame,sampleBrowserPlayback(clock,3).playing],[3,true]);
 assert.deepEqual([sampleBrowserPlayback(clock,4).sourceFrame,sampleBrowserPlayback(clock,4).playing],[3,false]);
 assert.deepEqual([sampleBrowserPlayback(clock,10).sourceFrame,sampleBrowserPlayback(clock,10).playing],[0,true]);
 assert.deepEqual([sampleBrowserPlayback(clock,11).sourceFrame,sampleBrowserPlayback(clock,11).playing],[1,true]);
 const seekEnd=compileBrowserPlayback({fps:10,frames:20,sourceFps:10,sourceFrames:4,events:[{at:0,action:'seek',to:.3},{at:0,action:'play'}]});
 assert.equal(sampleBrowserPlayback(seekEnd,0).sourceFrame,0);
});

test('metadata-only revision preserves the original non-grid clip timing',()=>{
 const model=compileTimeline({timelineDuration:8,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:.02,duration:1.01,label:'A',kind:'video',asset:'old',initiallyDocked:true}],assemblySeconds:1,travelSeconds:.5,revisions:[{at:2,duration:1,clips:[{id:'a',label:'B'}]}]},'assemble',1280,720,24,120);
 const value=sampleBrowserTimeline(model,72,24).clips[0];
 assert.equal(value.at,.02);assert.equal(value.duration,1.01);assert.equal(value.label,'B');
});

test('adjacent atomic reversions do not reuse an earlier patch identity',()=>{
 for(const field of ['label','asset']){
  const model=compileTimeline({timelineDuration:8,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'A',kind:'video',asset:'old',initiallyDocked:true}],assemblySeconds:.5,travelSeconds:.1,revisions:[{at:1,duration:1,clips:[{id:'a',[field]:field==='label'?'B':'new'}]},{at:2,duration:1,clips:[{id:'a',[field]:field==='label'?'A':'old'}]}]},'assemble',1280,720,24,120);
  const a=sampleBrowserTimeline(model,0,24),b=sampleBrowserTimeline(model,48,24),end=sampleBrowserTimeline(model,72,24);
  assert.deepEqual(end.clips,a.clips);assert.notEqual(end.id,a.id);
  assert.notEqual(b.id,a.id);assert.notEqual(b.id,end.id);
  assert.equal(b.id,sampleBrowserTimeline(model,71,24).id);
 }
});

test('non-frame-aligned reversions never reuse an ID after another state',()=>{
 const model=compileTimeline({timelineDuration:8,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'A',kind:'label',initiallyDocked:true}],assemblySeconds:.5,travelSeconds:.1,revisions:[{at:1,duration:.5,clips:[{id:'a',at:1}]},{at:1.501,duration:.9,clips:[{id:'a',at:0}]}]},'assemble',1280,720,24,100);
 let previous=null;const seen=new Set();
 for(let frame=0;frame<100;frame++){
  const {id}=sampleBrowserTimeline(model,frame,24);
  if(id!==previous){assert.equal(seen.has(id),false,`reused at frame ${frame}`);seen.add(id);previous=id;}
 }
});

test('playback keeps the last presented frame on a rate-mismatched overshoot',()=>{
 const clock=compileBrowserPlayback({fps:10,frames:20,sourceFps:20,sourceFrames:8,events:[{at:0,action:'play'},{at:.6,action:'play'}]});
 assert.deepEqual(Array.from({length:5},(_,i)=>sampleBrowserPlayback(clock,i).sourceFrame),[0,2,4,6,6]);
 assert.equal(sampleBrowserPlayback(clock,3).playing,true);
 assert.equal(sampleBrowserPlayback(clock,4).playing,false);
 assert.deepEqual([sampleBrowserPlayback(clock,6).sourceFrame,sampleBrowserPlayback(clock,6).playing],[6,true]);
 assert.deepEqual([sampleBrowserPlayback(clock,7).sourceFrame,sampleBrowserPlayback(clock,7).playing],[6,false]);
});

test('move-only revisions retain the authored off-grid duration',()=>{
 const model=compileTimeline({timelineDuration:8,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:.02,duration:1.01,label:'A',kind:'label',initiallyDocked:true}],assemblySeconds:1,travelSeconds:.5,revisions:[{at:2,duration:1,clips:[{id:'a',at:2}]}]},'assemble',1280,720,24,120);
 for(const frame of [49,60,72])assert.equal(sampleBrowserTimeline(model,frame,24).clips[0].duration,1.01);
 assert.equal(sampleBrowserTimeline(model,72,24).clips[0].at,2);
});

test('alternating trims and moves carry the previous canonical duration',()=>{
 const model=compileTimeline({timelineDuration:10,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,duration:1,label:'A',kind:'label',initiallyDocked:true}],assemblySeconds:.5,travelSeconds:.1,revisions:[{at:1,duration:1,clips:[{id:'a',duration:1.03}]},{at:2.5,duration:1,clips:[{id:'a',at:2.025}]},{at:4,duration:1,clips:[{id:'a',duration:1.51}]},{at:5.5,duration:1,clips:[{id:'a',at:4}]}]},'assemble',1280,720,24,192);
 const sample=frame=>sampleBrowserTimeline(model,frame,24).clips[0];
 assert.equal(sample(48).duration,1.0417);
 assert.equal(sample(72).duration,1.0417);
 assert.equal(sample(84).duration,1.0417);
 assert.equal(sample(84).at,2.0417);
 assert.equal(sample(120).duration,1.5);
 assert.equal(sample(144).duration,1.5);
 assert.equal(sample(156).duration,1.5);
 assert.equal(sample(156).at,4);
});
const modern={id:'modern',title:'Modern',fps:24,canvas:{width:1280,height:720},duration:8,workspace:{id:'w',projectName:'W',timelineId:'t',timelineName:'T',seed:{config:{output:{fps:24,resolution:'1280x720',file:'x.mp4'},tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:0,clipType:'media',asset:'old',hold:2}]},registry:{assets:{old:{type:'video/mp4',file:'old.mp4'},next:{type:'video/mp4',file:'next.mp4'}}}}},panels:{inspector:'host:properties'},poses:[{at:0,layout:'dock',panel:'inspector',lanes:[]}],chat:{seed:4,messages:[],actions:[{id:'a1',start:1,end:2,name:'work',status:'running'}]},timeline:{revisions:[{at:4,duration:1,clips:[{id:'a',at:1,asset:'next'}]}]},playback:[{at:0,action:'play'}]};
test('modern compilation validates and deterministically samples authored cues',()=>{
 const result=compileModernBrowserDemo(modern,poseRegistry);
 assert.equal(result.totalFrames,192);
 assert.deepEqual(sampleModernBrowserDemo(result,120),sampleModernBrowserDemo(result,120));
 assert.equal(sampleModernBrowserDemo(result,120).timeline.clips[0].asset,'next');
 assert.equal(sampleModernBrowserDemo(result,120).conversation[0].pairs[0].result,null);
});
test('modern compiler names unsupported label cues and rejects unknown structure and references',()=>{
 const label=structuredClone(modern);label.timeline.revisions[0].clips[0].label='renamed';
 assert.throws(()=>compileModernBrowserDemo(label,poseRegistry),/revision 1 clip a.*label/i);
 for(const change of [p=>p.unknown=true,p=>p.chat.actions[0].status='waiting',p=>p.poses[0].unknown=1,p=>p.timeline.revisions[0].clips[0].mystery=1,p=>p.timeline.revisions[0].clips[0].asset='missing',p=>p.chat.actions[0].end=.5,p=>p.playback[0].at=9]){
  const invalid=structuredClone(modern);change(invalid);assert.throws(()=>compileModernBrowserDemo(invalid,poseRegistry));
 }
});

test('cumulative revision extent and seek use the changed workspace duration',()=>{
 const input=structuredClone(modern);input.duration=12;input.timeline.revisions=[{at:4,duration:1,clips:[{id:'a',at:5}]},{at:6,duration:1,clips:[{id:'a',duration:4}]}];input.playback=[{at:8,action:'seek',to:8},{at:8,action:'play'}];
 const compiled=compileModernBrowserDemo(input,poseRegistry);
 assert.equal(compiled.timeline.duration,9);
 assert.equal(sampleModernBrowserDemo(compiled,192).playback.sourceFrame,192);
 assert.equal(sampleModernBrowserDemo(compiled,200).playback.playing,true);
});
test('growing timeline advances under the prior bound before re-anchoring',()=>{
 const bounds=[48,48,48,48,48,48,48,48,49,50,51,51,51,51];
 const clock=compileBrowserPlayback({fps:24,frames:bounds.length,sourceFps:24,sourceFrames:48,bounds,events:[{at:0,action:'play'}]});
 assert.deepEqual([7,8,9,10,11].map(frame=>sampleBrowserPlayback(clock,frame).sourceFrame),[7,7,8,9,9]);
});

test('delivered edits re-anchor playback even when timeline duration is unchanged',()=>{
 const bounds=Array(16).fill(96),reanchors=Array.from({length:16},(_,i)=>i===8);
 const clock=compileBrowserPlayback({fps:24,frames:16,sourceFps:24,sourceFrames:96,bounds,reanchors,events:[{at:0,action:'play'}]});
 assert.deepEqual([7,8,9,10].map(frame=>sampleBrowserPlayback(clock,frame).sourceFrame),[7,7,8,9]);
});

test('variable duration playback corrects a shortened playhead and preserves play',()=>{
 const clock=compileBrowserPlayback({fps:10,frames:20,sourceFps:10,sourceFrames:20,bounds:Array.from({length:20},(_,i)=>i<10?20:6),events:[{at:0,action:'play'}]});
 assert.equal(sampleBrowserPlayback(clock,9).sourceFrame,9);
 assert.deepEqual([sampleBrowserPlayback(clock,10).sourceFrame,sampleBrowserPlayback(clock,10).playing],[5,false]);
 assert.deepEqual([sampleBrowserPlayback(clock,11).sourceFrame,sampleBrowserPlayback(clock,11).playing],[5,false]);
});

test('build-up re-add uses App canonical start and end from the arrival onward',()=>{
 const model=compileTimeline({timelineDuration:8,tracks:[{id:'v',label:'V'}],clips:[{id:'a',track:'v',at:.02,duration:1.01,label:'A',kind:'label'}],assemblySeconds:1,travelSeconds:.5,buildUp:{}},'assemble',1280,720,24,120);
 assert.deepEqual(sampleBrowserTimeline(model,0,24).clips,[]);
 const clip=sampleBrowserTimeline(model,12,24).clips[0];
 assert.equal(clip.at,0);assert.equal(clip.duration,1.0417);
});
test('modern grammar rejects prototype keys and result on running actions',()=>{
 const extra=structuredClone(modern);extra.constructor='bad';assert.throws(()=>compileModernBrowserDemo(extra,poseRegistry),/constructor/);
 const pending=structuredClone(modern);pending.chat.actions[0].result='Needs review';assert.throws(()=>compileModernBrowserDemo(pending,poseRegistry),/action a1.*result/);
});

test('modern prompts type in the composer then appear once as a sent message',()=>{
 const input=structuredClone(modern);input.chat.messages=[{id:'prompt',role:'user',at:0,duration:1,text:'Build it.'}];
 const compiled=compileModernBrowserDemo(input,poseRegistry),typing=sampleModernBrowserDemo(compiled,12),sent=sampleModernBrowserDemo(compiled,24);
 assert.ok(typing.draft.length>0&&typing.draft.length<'Build it.'.length);assert.equal(typing.conversation.some(item=>item.key==='prompt'),false);
 assert.equal(sent.draft,'');assert.equal(sent.conversation.filter(item=>item.key==='prompt').length,1);
 const overlap=structuredClone(input);overlap.chat.messages.push({id:'other',role:'user',at:.5,duration:1,text:'Again'});assert.throws(()=>compileModernBrowserDemo(overlap,poseRegistry),/overlapping composer/);
});
test('modern workspace accepts the App registry-duration trim fallback',()=>{
 const input=structuredClone(modern);delete input.workspace.seed.config.clips[0].hold;input.workspace.seed.registry.assets.old.duration=2;
 const compiled=compileModernBrowserDemo(input,poseRegistry);assert.equal(compiled.timeline.clips[0].duration,2);
});

test('overlapping spotlights on different targets fail by cue; matching targets coexist',()=>{
 const input=structuredClone(poseScript);input.accents.push({at:2.5,duration:1,target:'panel',effect:'spotlight'});
 assert.throws(()=>compileBrowserPoses(input,poseRegistry),/cues 1 \(lane.words\) and 2 \(panel\).*overlap/);
 input.accents[1].target='lane.words';assert.equal(sampleBrowserPoses(compileBrowserPoses(input,poseRegistry),26).accents.length,2);
});

test('build-up re-add preserves original timing for App canonicalization',()=>{
 for(const source of [{at:.02,hold:1.01},{at:.02,from:.02,to:1.03,speed:1.5}]){
  const input=structuredClone(modern);input.timeline={buildUp:{}};input.workspace.seed.config.clips[0]={id:'a',track:'v',clipType:'media',asset:'old',...source};
  const model=compileModernBrowserDemo(input,poseRegistry);
  const frame=Math.ceil(model.timeline.clips[0].arrival*input.fps);
  const patch=sampleModernBrowserDemo(model,frame).patch.patch;
  const add=patch.operations.find(op=>op.op==='clip.add'),update=patch.operations.find(op=>op.op==='clip.update');
  assert.equal(add.payload.at,source.at);
  if(source.hold!==undefined)assert.equal(update.payload.hold,source.hold);
  else{assert.equal(update.payload.from,source.from);assert.equal(update.payload.to,source.to);assert.equal(update.payload.speed,source.speed);}
 }
});
test('build-up rejects dropped recreated fields without restricting initial clips',()=>{
 const input=structuredClone(modern);input.timeline={buildUp:{}};const clip=input.workspace.seed.config.clips[0];clip.from=.1;clip.to=1.4;
 assert.throws(()=>compileModernBrowserDemo(input,poseRegistry),/buildUp clip a.*hold with trim/);
 delete clip.from;delete clip.to;clip.keyframes=[{time:0,value:1}];
 assert.throws(()=>compileModernBrowserDemo(input,poseRegistry),/buildUp clip a.*keyframes/);
 input.timeline.buildUp.initial=['a'];assert.doesNotThrow(()=>compileModernBrowserDemo(input,poseRegistry));
});

test('modern snapshots report the measured player as a container, not assumed media',()=>{
 const compiled=compileModernBrowserDemo(modern,poseRegistry),plan=sampleModernBrowserDemo(compiled,120);
 const observed={sourceFrame:plan.sourceFrame,ready:true,workspace:'w',player:'p',anchors:{'player.media':box}};
 const player=browserSnapshot(compiled,plan,observed).objects[0];
 assert.equal(player.kind,'container');assert.equal(player.representation,'browser-dom');
 for(const field of ['asset','binding','sourceFrame'])assert.equal(Object.hasOwn(player,field),false);
 const legacy=compiledLegacyPlayer();assert.equal(legacy.kind,'video');assert.equal(legacy.asset,'clip');
});
function compiledLegacyPlayer(){const p=compiled(),plan=sampleBrowserDemo(p,0);return browserSnapshot(p,plan,{sourceFrame:plan.sourceFrame,ready:true,workspace:'w',player:'p',anchors:{'player.media':box}}).objects[0];}
test('modern capture receipts include the waiting-action limitation',()=>{
 assert.ok(captureLimitsFor('modern').includes(WAITING_ACTION_LIMIT));
 assert.match(WAITING_ACTION_LIMIT,/waiting action state.*App presentation change/i);
 assert.equal(captureLimitsFor(undefined).includes(WAITING_ACTION_LIMIT),false);
 assert.ok(captureLimitsFor('modern',{scriptedChat:true}).includes(SCRIPTED_CHAT_LIMIT));
 assert.match(SCRIPTED_CHAT_LIMIT,/scripted and director-authored.*live assistant or tool outcomes were not reproduced.*chat comparison unavailable.*503/i);
 assert.equal(captureLimitsFor('modern').includes(SCRIPTED_CHAT_LIMIT),false);
 assert.equal(captureLimitsFor(undefined,{scriptedChat:true}).includes(SCRIPTED_CHAT_LIMIT),false);
});

test('modern receipts disclose animation control limitations',()=>{
 assert.ok(captureLimitsFor('modern').includes(ANIMATION_CONTROL_LIMIT));
 assert.match(ANIMATION_CONTROL_LIMIT,/one frame late.*initially paused.*later played.*Arbitrary animation controls/i);
 assert.equal(captureLimitsFor(undefined).includes(ANIMATION_CONTROL_LIMIT),false);
});

test('authored speed on a hold is rejected only where App would drop it',()=>{
 const input=structuredClone(modern);input.timeline={buildUp:{}};input.workspace.seed.config.clips[0].speed=1;
 assert.throws(()=>compileModernBrowserDemo(input,poseRegistry),/buildUp clip a.*hold with speed/);
 input.timeline.buildUp.initial=['a'];assert.doesNotThrow(()=>compileModernBrowserDemo(input,poseRegistry));
 input.timeline.revisions=[{at:4,duration:1,clips:[{id:'a',duration:1}]}];
 assert.throws(()=>compileModernBrowserDemo(input,poseRegistry),/revision 1 clip a.*hold with speed/);
});

test('source-only tracks are excluded from App playback extent',()=>{
 const input=structuredClone(modern);delete input.timeline;input.playback=[];
 input.workspace.seed.config.tracks.push({id:'source',label:'Source',role:'source'});
 input.workspace.seed.config.clips.push({id:'ref',track:'source',at:0,clipType:'media',asset:'old',hold:20});
 const compiled=compileModernBrowserDemo(input,poseRegistry);
 assert.equal(compiled.playback.sourceFrames,48);
});

test('modern compiled project preserves publication basenames',()=>{
 const defaultProject=compileModernBrowserDemo(modern,poseRegistry);
 assert.equal(defaultProject.id,'modern');assert.equal(Object.hasOwn(defaultProject,'outputFile'),false);
 const named=compileModernBrowserDemo({...modern,outputFile:'custom-film.mp4'},poseRegistry);
 assert.equal(named.id,'modern');assert.equal(named.outputFile,'custom-film.mp4');
 assert.throws(()=>compileModernBrowserDemo({...modern,outputFile:'../bad.mp4'},poseRegistry),/Invalid App demo/);
});

test('modern capture applies spotlight only during its authored interval',async()=>{
 const input=structuredClone(modern);input.duration=5;input.fps=10;delete input.timeline;delete input.chat;delete input.playback;
 input.poses=[{at:0,name:'start',layout:'dock',panel:'inspector',lanes:[]},{at:2,name:'next',layout:'compact',panel:'inspector',lanes:[],transition:{duration:1}}];
 input.accents=[{at:1.2,duration:.2,target:'panel',effect:'spotlight'}];
 const p=compileModernBrowserDemo(input,poseRegistry),h=host();await captureBrowserDemo(p,h);
 assert.equal(h.captured[11].focus,null);assert.deepEqual(h.captured[12].focus,{box:other,opacity:1});
 assert.deepEqual(h.captured[13].focus,{box:other,opacity:1});
 for(let frame=14;frame<20;frame++)assert.equal(h.captured[frame].focus,null,`frame ${frame}`);
});

test('legacy director refuses every modern-only cue rather than dropping it',()=>{
 for(const [key,value] of [['duration',1],['poses',[]],['accents',[{at:0,target:'missing',effect:'spotlight',duration:1}]],['chat',{}],['timeline',{}],['playback',[{at:0,action:'seek',to:999}]]]){
  const mixed={...project,[key]:value};
  assert.throws(()=>compileLegacyBrowserDemo(mixed,registry),/Legacy demo cannot contain modern cue/);
  assert.throws(()=>compileBrowserDemo(mixed,registry));
 }
});

test('legacy launcher rejects mixed modern cues before capture',async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const {loadDemo}=await import('../browser-demo/plan.mjs');const directory=await mkdtemp(join(tmpdir(),'astrid-mixed-demo-'));
 try{
  const input={...project,id:'mixed',workspace:{id:'w',seed:{config:{output:{fps:30}},registry:{assets:{clip:{file:'fixture.mp4'}}}}},playback:[{at:0,action:'seek',to:999}]};
  await writeFile(join(directory,'definition.ts'),`export default ${JSON.stringify(input)};`);
  await assert.rejects(loadDemo(directory,'mixed'),/Legacy demo cannot contain modern cue playback/);
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('modern compilation rejects missing files for initial and replacement media',()=>{
 for(const [asset,pattern] of [['old',/Workspace clip a.*old.*file/],['next',/revision 1 clip a.*next.*file/]]){
  for(const type of ['video/mp4','image/png']){
   const input=structuredClone(modern);delete input.workspace.seed.registry.assets[asset].file;input.workspace.seed.registry.assets[asset].type=type;
   assert.throws(()=>compileModernBrowserDemo(input,poseRegistry),pattern);
  }
 }
});

test('source-only media does not require file locators in visual preflight',()=>{
 const input=structuredClone(modern);input.workspace.seed.config.tracks.push({id:'references',label:'References',role:'source'});
 input.workspace.seed.registry.assets.reference={type:'video/mp4',duration:2,media_id:'managed-source'};
 input.workspace.seed.registry.assets.reference2={type:'image/png',duration:2,media_id:'managed-replacement'};
 input.workspace.seed.config.clips.push({id:'ref',track:'references',at:0,clipType:'media',hold:2,asset:'reference'});
 input.timeline.revisions=[{at:4,duration:1,clips:[{id:'ref',asset:'reference2'}]}];
 assert.doesNotThrow(()=>compileModernBrowserDemo(input,poseRegistry));
});
