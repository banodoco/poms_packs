import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {compileSequence,sequenceFrame} from '../../../../../../astrid_video/shared/sequence/model.ts';
const root=process.argv[2];if(!root)throw Error('Usage: verify-film.mjs PROJECT_ROOT');
const read=p=>JSON.parse(readFileSync(`${root}/${p}`,'utf8'));
const claims=read('render-receipt.json').proofClaims;
assert.deepEqual(claims.map(c=>[c.capture,c.scene,c.captureDetails.demo]),[['public','public-view','passing-shapes'],['moving','moving-view','moving-edit']]);
const publicSpec=read('output/resolved/public-view.json');
const publicScene=compileSequence(publicSpec.params,1600,900,24,168,publicSpec.anchors);
const distance=(a,b)=>Math.hypot((a.x-b.x)*1600,(a.y-b.y)*900);
for(const [frame,name] of [[48,'app:panel'],[120,'app:lane.words']])assert.ok(distance(sequenceFrame(publicScene,frame).camera.center,publicScene.appAnchor(name,frame))<1e-7,`Public camera must reach ${name}`);
const actorFrame=sequenceFrame(publicScene,144),actor=actorFrame.mink;
assert.ok(actor,'Public mink must be visible at its lane presentation');
const actorWorld={x:(actor.state.point.x-.5)/actorFrame.camera.zoom+actorFrame.camera.center.x,y:(actor.state.point.y-.5)/actorFrame.camera.zoom+actorFrame.camera.center.y};
assert.ok(distance(actorWorld,publicScene.appAnchor('app:lane.words',142))<1e-7,'Public mink must reach the lane');
const moving=read('output/resolved/moving-view.json'),track=moving.anchors['moving-capture'],c=compileSequence(moving.params,1600,900,24,96,moving.anchors);
let first,last,maxOffset=0;const changed=[];
for(let frame=1;frame<track.frames.length;frame++){
 const before=track.frames[frame-1].anchors['clip.shapes'],now=track.frames[frame].anchors['clip.shapes'];assert.ok(before&&now,`Missing derivative clip at ${frame}`);
 if(JSON.stringify(before)===JSON.stringify(now))continue;
 const point=c.appAnchor('app:clip.shapes',frame),camera=sequenceFrame(c,frame).camera.center;
 first??=c.appAnchor('app:clip.shapes',frame-1);last=point;changed.push(frame);maxOffset=Math.max(maxOffset,distance(point,camera));
}
assert.ok(changed.length>0&&distance(first,last)>1,'The derivative clip must actually move');
assert.ok(maxOffset<1e-7,'Camera must follow every moving frame');
const audit=claims[1].captureDetails.patchAudit;assert.ok(Array.isArray(audit)&&audit.some(event=>event.outcome==='applied'),'Moving capture needs an applied App patch');assert.ok(audit.every(event=>!['failed','conflict'].includes(event.outcome)),'Moving capture patch audit must not contain failures');
console.log(JSON.stringify({public:'camera reached transcript panel and words lane; mink reached lane',movingFrames:changed,clipMovementPixels:distance(first,last),maximumFollowOffsetPixels:maxOffset,appliedPatches:audit.filter(event=>event.outcome==='applied').length}));
