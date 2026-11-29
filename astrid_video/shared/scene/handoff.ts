/** Generic identity-preserving transition over a shared scene clock. */
import {ease,arrival,interpolateBounds} from './primitives.ts';
import {objectAt,type Snapshot} from './objects.ts';
export type Transfer={id:string;start:number;end:number;representationChange?:'label-to-card';expectedAsset?:string;clock?:'hold'|'advance'};
export type Handoff={source:Snapshot;target:Snapshot;frames:number;objects:Transfer[];enter:string[]};
export function validateHandoff(h:Handoff){
 if(h.source.width!==h.target.width||h.source.height!==h.target.height||h.source.fps!==h.target.fps||!Number.isInteger(h.frames)||h.frames<2||!h.objects.length)throw Error('Incompatible handoff canvas/clock');
 const ids=[...h.objects.map(o=>o.id),...h.enter];if(new Set(ids).size!==ids.length)throw Error('Duplicate transfer identity');
 for(const t of h.objects){const a=objectAt(h.source,t.id),b=objectAt(h.target,t.id);if(!Number.isInteger(t.start)||!Number.isInteger(t.end)||t.start<0||t.end<=t.start||t.end>=h.frames)throw Error('Invalid object arrival');
  if(t.clock!==undefined&&!['hold','advance'].includes(t.clock))throw Error('Invalid transfer clock');if(t.clock==='advance'&&(a.kind!=='video'||b.kind!=='video'))throw Error('Advance requires video');
  if(t.representationChange==='label-to-card'){if(a.kind!=='label'||b.kind!=='image'||!t.expectedAsset||b.asset!==t.expectedAsset||!b.binding)throw Error(`Unapproved representation change ${t.id}`);}
  else if(a.kind!==b.kind||a.asset!==b.asset||a.binding!==b.binding||((a.kind==='image'||a.kind==='video')&&!a.binding)||a.kind==='video'&&(t.clock==='advance'?b.sourceFrame-a.sourceFrame!==h.frames-1:a.sourceFrame!==b.sourceFrame))throw Error(`Handoff media/clock mismatch ${t.id}`);
 }
 for(const id of h.enter){if(h.source.objects.some(x=>x.id===id))throw Error(`Existing object cannot enter as new: ${id}`);objectAt(h.target,id);}
 return h;
}
export function handoffFrame(h:Handoff,frame:number){if(!Number.isInteger(frame)||frame<0||frame>=h.frames)throw Error('Frame outside handoff');const p=frame/(h.frames-1);
 return {frame,chrome:ease(p),objects:h.objects.map(t=>{const a=objectAt(h.source,t.id),b=objectAt(h.target,t.id),q=arrival(frame,t.start,t.end);return {id:t.id,box:interpolateBounds(a.box,b.box,q,true),sourceFrame:a.sourceFrame+(t.clock==='advance'?frame:0),appearance:ease((q-.28)/.48),opacity:1};}),enter:h.enter.map(id=>({id,box:objectAt(h.target,id).box,opacity:ease((p-.62)/.38)}))};
}
