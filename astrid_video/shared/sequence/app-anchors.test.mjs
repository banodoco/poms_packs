import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileSequence,sequenceFrame} from './model.ts';
const frames=48, fps=24;
const track={width:1600,height:900,fps,frameCount:frames,frames:Array.from({length:frames},(_,frame)=>({frame,anchors:{panel:{x:800,y:0,width:400,height:450},'clip.moving':{x:frame*10,y:450,width:100,height:100},'lane.words':{x:400,y:600,width:200,height:100}}}))};
const spec={world:{width:2,height:1},panels:[{id:'app',kind:'video',asset:'capture',rect:{x:0,y:0,width:2,height:1},sourceEnd:2}],camera:[{at:0,center:{x:1,y:.5}},{at:1,mode:'follow',target:'app:clip.moving',duration:1,easing:'settle'}],actor:{start:{x:0,y:0},cues:[{at:0,action:'run',duration:1,to:'app:lane.words'}]}};
const compile=(s=spec,t=track)=>compileSequence(s,1600,900,fps,frames,{capture:t});
test('maps sampled app anchors and actor endpoint into the fitted panel',()=>{const c=compile();const p=sequenceFrame(c,36);assert.ok(Math.abs(p.camera.center.x-(410/1600+.5))<1e-8);const actor=sequenceFrame(c,24).mink;assert.ok(actor);assert.ok(Math.abs(actor.state.point.x-(.5+((500/1600+.5)-sequenceFrame(c,24).camera.center.x)))<1e-8);assert.notDeepEqual(sequenceFrame(c,30).camera.center,sequenceFrame(c,40).camera.center);});
test('rejects missing tracks, missing frames and missing names before sampling',()=>{assert.throws(()=>compileSequence(spec,1600,900,fps,frames),/anchor track/);assert.throws(()=>compile(spec,{...track,frames:track.frames.filter((_,i)=>i!==30)}),/Missing App anchor/);assert.throws(()=>compile({...spec,camera:[{at:0,target:'app:absent'}]}),/Missing App anchor/);});
test('default smoothstep remains distinct from settle easing',()=>{const c=compile(),other=compile({...spec,camera:[spec.camera[0],{...spec.camera[1],easing:'smooth'}]});assert.notDeepEqual(sequenceFrame(c,12).camera.center,sequenceFrame(other,12).camera.center);});
test('fractional trim and playAt sample the exact rasterized capture frame',()=>{
 const moving={width:1000,height:500,fps:24,frameCount:60,frames:Array.from({length:60},(_,frame)=>({frame,anchors:{moving:{x:frame*10,y:0,width:10,height:10}}}))};
 const source={world:{width:1,height:1},panels:[{id:'app',kind:'video',asset:'capture',rect:{x:0,y:0,width:1,height:1},sourceStart:.03,sourceEnd:1.5,playAt:.021}],camera:[{at:0,mode:'follow',target:'app:moving'}]};
 const c=compileSequence(source,1000,500,24,24,{capture:moving});
 assert.equal(sequenceFrame(c,0).camera.center.x,.015);
 assert.equal(sequenceFrame(c,1).camera.center.x,.015);
 assert.equal(sequenceFrame(c,2).camera.center.x,.025);
 const faster={...moving,fps:30,frameCount:70,frames:Array.from({length:70},(_,frame)=>({frame,anchors:{moving:{x:frame*10,y:0,width:10,height:10}}}))};
 assert.equal(sequenceFrame(compileSequence(source,1000,500,24,24,{capture:faster}),2).camera.center.x,.025);
});
test('moving follow with lead hands its live position to the next move',()=>{
 const moving={width:1000,height:500,fps:24,frameCount:48,frames:Array.from({length:48},(_,frame)=>({frame,anchors:{moving:{x:frame*10,y:0,width:10,height:10}}}))};
 const source={world:{width:1,height:1},panels:[{id:'app',kind:'video',asset:'capture',rect:{x:0,y:0,width:1,height:1},sourceEnd:2}],camera:[{at:0,target:'app:moving',mode:'follow',lead:{x:.05,y:0}},{at:1.5,center:{x:.8,y:.5},duration:.5}]};
 const c=compileSequence(source,1000,500,24,48,{capture:moving});
 assert.ok(Math.abs(sequenceFrame(c,23).camera.center.x-.285)<1e-9);
 assert.ok(Math.abs(sequenceFrame(c,24).camera.center.x-.295)<1e-9);
 assert.ok(sequenceFrame(c,25).camera.center.x>.295);
});
test('cover rejects an anchor entirely outside the visible panel crop',()=>{
 const source={world:{width:1,height:1},panels:[{id:'app',kind:'video',asset:'capture',rect:{x:0,y:0,width:1,height:1},sourceEnd:2,fit:'cover'}],camera:[{at:0,target:'app:edge'}]};
 const wide={width:2000,height:500,fps:24,frameCount:48,frames:Array.from({length:48},(_,frame)=>({frame,anchors:{edge:{x:0,y:0,width:20,height:20}}}))};
 assert.throws(()=>compileSequence(source,1000,500,24,48,{capture:wide}),/cropped out/);
 assert.doesNotThrow(()=>compileSequence({...source,panels:[{...source.panels[0],fit:'contain'}]},1000,500,24,48,{capture:wide}));
});

test('actor resolves a fractional cue at its first displayed arrival frame',()=>{
 const moving={width:1000,height:500,fps:24,frameCount:48,frames:Array.from({length:48},(_,frame)=>({frame,anchors:{moving:{x:frame*10,y:200,width:10,height:10}}}))};
 const source={world:{width:1,height:1},panels:[{id:'app',kind:'video',asset:'capture',rect:{x:0,y:0,width:1,height:1},sourceEnd:2}],camera:[{at:0,center:{x:.5,y:.5}}],actor:{start:{x:0,y:0},cues:[{at:0,duration:.26,action:'run',to:'app:moving'}]}};
 const c=compileSequence(source,1000,500,24,48,{capture:moving});
 assert.ok(Math.abs(sequenceFrame(c,7).mink.state.point.x-.075)<1e-9);
 const absent={...moving,frames:moving.frames.map((r,i)=>i===7?{...r,anchors:{}}:r)};
 assert.throws(()=>compileSequence(source,1000,500,24,48,{capture:absent}),/Missing App anchor/);
});

test('cut and move freeze app targets while follow samples each frame',()=>{
 const changing={...track,frames:track.frames.map((record,i)=>({...record,anchors:i===10?{}:record.anchors}))};
 const cut={...spec,actor:undefined,camera:[{at:0,mode:'cut',target:'app:clip.moving'}]};
 const c=compile(cut,changing);assert.deepEqual(sequenceFrame(c,0).camera.center,sequenceFrame(c,20).camera.center);
 assert.throws(()=>compile({...cut,camera:[{at:0,mode:'follow',target:'app:clip.moving'}]},changing),/Missing App anchor/);
});

test('transition after a cut starts from its frozen position',()=>{
 const source={...spec,actor:undefined,camera:[{at:0,mode:'cut',target:'app:clip.moving'},{at:1,center:{x:1,y:.5},duration:.5}]};
 const c=compile(source);assert.deepEqual(sequenceFrame(c,12).camera.center,sequenceFrame(c,0).camera.center);
});
test('proof camera follows on every frame while the clip moves',()=>{
 const source={...spec,actor:undefined,camera:[{at:0,center:{x:1,y:.5}},{at:.75,mode:'follow',target:'app:clip.moving',duration:.5},{at:3,center:{x:1,y:.5},duration:.5}]};
 const longer={...track,frameCount:96,frames:[...track.frames,...track.frames.map((x,i)=>({...x,frame:i+48}))]};
 const c=compileSequence(source,1600,900,24,96,{capture:longer});
 for(let frame=24;frame<48;frame++)assert.deepEqual(sequenceFrame(c,frame).camera.center,c.appAnchor('app:clip.moving',frame));
});

test('a cut after follow does not require the vanished anchor on the cut frame',()=>{
 const changing={...track,frames:track.frames.map((record,i)=>({...record,anchors:i>=12?{}:record.anchors}))};
 const source={...spec,actor:undefined,camera:[{at:0,mode:'follow',target:'app:clip.moving'},{at:.5,mode:'cut',center:{x:1,y:.5}}]};
 const c=compile(source,changing);assert.deepEqual(sequenceFrame(c,12).camera.center,{x:1,y:.5});
});

test('capture-end clamp matches the rasterizer while a short sidecar fails closed',()=>{
 const moving={width:1000,height:500,fps:24,frameCount:24,frames:Array.from({length:24},(_,frame)=>({frame,anchors:{moving:{x:frame*10,y:0,width:10,height:10}}}))};
 const source={world:{width:1,height:1},panels:[{id:'app',kind:'video',asset:'capture',rect:{x:0,y:0,width:1,height:1},sourceStart:.03,sourceEnd:1}],camera:[{at:0,mode:'follow',target:'app:moving'}]};
 const c=compileSequence(source,1000,500,24,24,{capture:moving});assert.equal(sequenceFrame(c,23).camera.center.x,.235);
 assert.throws(()=>compileSequence(source,1000,500,24,24,{capture:{...moving,frames:moving.frames.slice(0,23)}}),/Missing App anchor/);
});
test('hold keeps the cut framing when the target moves or disappears',()=>{
 const changing={...track,frames:track.frames.map((record,i)=>({...record,anchors:i>=12?{}:record.anchors}))};
 const source={...spec,actor:undefined,camera:[{at:0,mode:'cut',target:'app:clip.moving'},{at:.5,mode:'hold',target:'app:clip.moving'}]};
 const c=compile(source,changing);assert.deepEqual(sequenceFrame(c,11).camera.center,sequenceFrame(c,12).camera.center);
});

test('ordinary panel holds retain their established moving-panel framing',()=>{
 const source={world:{width:2,height:1},panels:[{id:'panel',kind:'title',title:'A',rect:{x:0,y:0,width:1,height:1},poses:[{at:1,x:1,y:0,width:1,height:1}]}],camera:[{at:0,target:'panel'},{at:1,mode:'hold',target:'panel'}]};
 const c=compileSequence(source,1000,500,24,48);assert.equal(sequenceFrame(c,24).camera.center.x,1.5);
});
test('hold after follow freezes its last displayed position and lead',()=>{
 const changing={...track,frames:track.frames.map((record,i)=>({...record,anchors:i>=12?{}:record.anchors}))};
 const source={...spec,actor:undefined,camera:[{at:0,mode:'follow',target:'app:clip.moving',lead:{x:.05,y:0}},{at:.5,mode:'hold',target:'app:clip.moving'}]};
 const c=compile(source,changing);assert.deepEqual(sequenceFrame(c,11).camera.center,sequenceFrame(c,12).camera.center);
});
