import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {compileSequence,sequenceFrame} from '../../../../../../astrid_video/shared/sequence/model.ts';
const root=process.argv[2];if(!root)throw Error('Usage: verify-film.mjs PROJECT_ROOT');
const read=p=>JSON.parse(readFileSync(`${root}/${p}`,'utf8'));
const receipt=read('render-receipt.json'),claims=receipt.proofClaims;
assert.deepEqual(claims.map(c=>[c.capture,c.scene,c.captureDetails.demo]),[['public','public-view','passing-shapes'],['moving','moving-view','moving-edit']]);
const publicSpec=read('output/resolved/public-view.json'),publicTrack=publicSpec.anchors['public-capture'];
assert.ok(publicTrack.frames[48].anchors.panel);assert.ok(publicTrack.frames[120].anchors['lane.words']);
const moving=read('output/resolved/moving-view.json'),track=moving.anchors['moving-capture'],c=compileSequence(moving.params,1600,900,24,96,moving.anchors);
let min=Infinity,max=-Infinity,maxOffset=0;
for(let frame=24;frame<48;frame++){
 const point=c.appAnchor('app:clip.shapes',frame),camera=sequenceFrame(c,frame).camera.center;
 min=Math.min(min,point.x);max=Math.max(max,point.x);maxOffset=Math.max(maxOffset,Math.hypot((point.x-camera.x)*1600,(point.y-camera.y)*900));
}
assert.ok((max-min)*1600>1,'The derivative clip must actually move');assert.ok(maxOffset<1e-7,'Camera must follow every moving frame');
console.log(JSON.stringify({public:'named panel and words lane',movingFrames:[24,47],clipMovementPixels:(max-min)*1600,maximumFollowOffsetPixels:maxOffset}));
