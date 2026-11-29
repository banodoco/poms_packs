/** Domain adapters supply real frame plans; shared motion owns transfer timing.
 * The renderer paints objects from these plans, never crops a composite frame. */
import {compileActivity,activityFrame} from '../activity/model.ts';
import {compileTimeline,timelineFrame} from '../timeline/model.ts';
import {compile} from '../composition/compile.ts';
import {framePlan} from '../composition/engine.ts';
import {snapshot,type SceneSource} from './adapters.ts';
import {validateHandoff,handoffFrame,type Transfer} from './handoff.ts';
export type Endpoint={source:SceneSource;frames:number;frame:number};
export type Boundary={width:number;height:number;fps:number;frames:number;from:Endpoint;to:Endpoint;objects:Transfer[];enter:string[]};
function surface(e:Endpoint,w:number,h:number,fps:number){
 const s=e.source;
 if(s.engine==='activity'){
  const a=activityFrame(compileActivity(s.params,w,h,fps,e.frames),e.frame);
  if(!a.timeline||!a.timelineLayout||a.expand!==1)throw Error('Boundary requires a fully expanded activity timeline');
  return {kind:'timeline' as const,layout:a.timelineLayout,frame:a.timeline,visibleIds:a.visibleIds};
 }
 if(s.engine==='timeline'){
  const c=compileTimeline(s.params,s.mode,w,h,fps,e.frames);return {kind:'timeline' as const,layout:c,frame:timelineFrame(c,e.frame),visibleIds:c.clips.map(x=>x.id)};
 }
 if(s.engine==='composition')return {kind:'composition' as const,frame:framePlan(compile(s.params,fps,w,h,e.frames),e.frame)};
 throw Error('No live surface adapter for this engine');
}
export function compileBoundary(b:Boundary){
 const {width:w,height:h,fps}=b;
 const a=snapshot(b.from.source,w,h,fps,b.from.frames,b.from.frame),z=snapshot(b.to.source,w,h,fps,b.to.frames,b.to.frame);
 const handoff=validateHandoff({source:a,target:z,frames:b.frames,objects:b.objects,enter:b.enter});
 const source=surface(b.from,w,h,fps),target=surface(b.to,w,h,fps);
 const check=(s:ReturnType<typeof surface>,ids:string[])=>{for(const id of ids){const layers=s.kind==='timeline'?s.frame.blocks:s.frame.layers; if(layers.filter(x=>x.id===id).length!==1)throw Error(`No unique independently paintable object ${id}`);}};
 check(source,b.objects.map(x=>x.id));check(target,[...b.objects.map(x=>x.id),...b.enter]);
 return {source,target,handoff,frames:Array.from({length:b.frames},(_,i)=>handoffFrame(handoff,i))};
}
