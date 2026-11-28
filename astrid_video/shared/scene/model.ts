/** Renderer-neutral scene boundary. Geometry is resolved, in the output canvas's
 * pixel space. The semantic media slot/binding is distinct from a visual skin. */
import type {Bounds} from '../organism';
import {compileActivity,activityFrame,type ActivitySettings} from '../activity/model';
import {compileTimeline,timelineFrame,type Settings,type Mode} from '../timeline/model';
import {compile} from '../composition/compile';
import {framePlan} from '../composition/engine';
import type {Composition,Compiled} from '../composition/types';
import {compileSequence,sequenceFrame,type Sequence} from '../sequence/model';
export type ObjectState={id:string;kind:'image'|'video'|'label'|'text'|'container'|'shape';box:Bounds;asset?:string;binding?:string;sourceFrame:number;parent?:string;visible:boolean;representation:string;label?:string};
export type Snapshot={width:number;height:number;fps:number;frame:number;objects:ObjectState[]};
export type SceneSource={engine:'activity';params:ActivitySettings}|{engine:'timeline';params:Settings;mode:Mode}|{engine:'composition';params:Composition}|{engine:'sequence';params:Sequence};
const offset=(b:Bounds,x:number,y:number):Bounds=>({...b,x:b.x+x,y:b.y+y});
const inBounds=(b:Bounds,w:number,h:number)=>[b.x,b.y,b.width,b.height].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.width>0&&b.height>0&&b.x+b.width<=w+1e-7&&b.y+b.height<=h+1e-7;
export function compositionSnapshot(c:Compiled,frame:number):Snapshot{
 const f=framePlan(c,frame);const objects:ObjectState[]=f.layers.map(l=>({id:l.id,kind:l.content.kind,box:l.box,asset:l.content.asset,binding:l.content.asset?c.input.mediaBindings?.[l.content.asset]:undefined,sourceFrame:l.sourceFrame+Math.round((l.content.sourceStart??0)*c.fps),visible:l.reveal.progress===1,representation:'composition-card',label:l.content.text}));
 return {width:c.width,height:c.height,fps:c.fps,frame,objects};
}
export function snapshot(source:SceneSource,width:number,height:number,fps:number,frames:number,frame:number):Snapshot{
 if(![width,height,fps,frames,frame].every(Number.isInteger)||width<1||height<1||fps<1||frames<1||frame<0||frame>=frames)throw Error('Invalid snapshot clock');
 let objects:ObjectState[]=[];
 const binding=(asset?:string)=>asset&&source.params.mediaBindings?.[asset];
 if(source.engine==='activity'||source.engine==='timeline'){
  const a=source.engine==='activity'?activityFrame(compileActivity(source.params,width,height,fps,frames),frame):undefined;
  if(a&&!a.timeline)throw Error('Activity snapshot currently requires timeline output');
  const f=a?a.timeline!:timelineFrame(compileTimeline(source.params as Settings,(source as {mode:Mode}).mode,width,height,fps,frames),frame);
  const p=a?a.outputBox:{x:0,y:0};
  objects=f.blocks.filter(b=>!a||a.visibleIds.includes(b.id)).map(b=>({id:b.id,kind:b.kind,box:offset(b.box,p.x,p.y),asset:b.asset,binding:binding(b.asset)??(source.engine==='activity'&&source.params.output.kind==='timeline'&&b.asset?source.params.output.timeline.mediaBindings?.[b.asset]:undefined),sourceFrame:b.sourceFrame,visible:b.p===1&&!b.moving,representation:'timeline-strip',label:b.label}));
  objects.push(...f.players.map(b=>({id:b.id,kind:'video' as const,box:offset(b.box,p.x,p.y),asset:b.asset,binding:binding(b.asset),sourceFrame:b.sourceFrame,visible:f.playerOpacity===1,representation:'timeline-player',label:b.label})));
 }else if(source.engine==='composition'){
  return compositionSnapshot(compile(source.params,fps,width,height,frames),frame);
 }else{
  const f=sequenceFrame(compileSequence(source.params,width,height,fps,frames),frame);
  objects=f.layers.map(l=>({id:l.id,kind:l.kind==='title'?'text':l.kind,box:l.box,asset:l.asset,binding:binding(l.asset),sourceFrame:l.sourceFrame+Math.round(l.sourceStart*fps),visible:l.visible,representation:'sequence-panel',label:l.title}));
 }
 return {width,height,fps,frame,objects};
}
export function objectAt(s:Snapshot,id:string):ObjectState{
 const matches=s.objects.filter(o=>o.id===id);if(matches.length!==1)throw Error(`Missing or ambiguous object ${id}`);const o=matches[0];if(!o.visible||!inBounds(o.box,s.width,s.height))throw Error(`Object ${id} is not fully available`);return o;
}
export type Transfer={id:string;start:number;end:number;representationChange?:'label-to-card';expectedAsset?:string};
export type Handoff={source:Snapshot;target:Snapshot;frames:number;objects:Transfer[];enter:string[]};
export function validateHandoff(h:Handoff){
 if(h.source.width!==h.target.width||h.source.height!==h.target.height||h.source.fps!==h.target.fps||!Number.isInteger(h.frames)||h.frames<2||!h.objects.length)throw Error('Incompatible handoff canvas/clock');
 const ids=[...h.objects.map(o=>o.id),...h.enter];if(new Set(ids).size!==ids.length)throw Error('Duplicate transfer identity');
 for(const t of h.objects){const a=objectAt(h.source,t.id),b=objectAt(h.target,t.id);if(!Number.isInteger(t.start)||!Number.isInteger(t.end)||t.start<0||t.end<=t.start||t.end>=h.frames)throw Error('Invalid object arrival');
  if(t.representationChange==='label-to-card'){if(a.kind!=='label'||b.kind!=='image'||!t.expectedAsset||b.asset!==t.expectedAsset||!b.binding)throw Error(`Unapproved representation change ${t.id}`);}
  else if(a.kind!==b.kind||a.asset!==b.asset||a.binding!==b.binding||((a.kind==='image'||a.kind==='video')&&!a.binding)||a.kind==='video'&&a.sourceFrame!==b.sourceFrame)throw Error(`Handoff media/clock mismatch ${t.id}`);
 }
 for(const id of h.enter){if(h.source.objects.some(x=>x.id===id))throw Error(`Existing object cannot enter as new: ${id}`);objectAt(h.target,id);}
 return h;
}
const clamp=(t:number)=>Math.max(0,Math.min(1,t));const ease=(t:number)=>{const p=clamp(t);return p*p*(3-2*p)};
const mix=(a:number,b:number,t:number)=>Math.round(a+(b-a)*t);
export function handoffFrame(h:Handoff,frame:number){if(!Number.isInteger(frame)||frame<0||frame>=h.frames)throw Error('Frame outside handoff');const p=frame/(h.frames-1);
 return {frame,chrome:ease(p),objects:h.objects.map(t=>{const a=objectAt(h.source,t.id),b=objectAt(h.target,t.id),q=ease((frame-t.start)/(t.end-t.start));return {id:t.id,box:{x:mix(a.box.x,b.box.x,q),y:mix(a.box.y,b.box.y,q),width:mix(a.box.width,b.box.width,q),height:mix(a.box.height,b.box.height,q)},appearance:ease((q-.28)/.48),opacity:1};}),enter:h.enter.map(id=>({id,box:objectAt(h.target,id).box,opacity:ease((p-.62)/.38)}))};
}
/** Nested local rectangles; independent visibility and content cues. All nodes
 * retain identity and may be used as anchors or relationship endpoints. */
export type Node={id:string;parent?:string;rect:Bounds;kind:'container'|'text'|'image'|'shape';text?:string;asset?:string;fill?:string;stroke?:string;font?:'sans'|'serif'|'mono';fontSize?:number;align?:'left'|'center'|'right';visibleAt?:number;hideAt?:number;opacity?:number;variants?:{at:number;text?:string;fill?:string;opacity?:number}[];poses?:{at:number;rect:Bounds;duration?:number}[]};
export type Link={id:string;from:string;to:string;visibleAt?:number;hideAt?:number;route?:'direct'|'below';color?:string;activeColor?:string;cycle?:{step:number;index:number;count:number;at:number}};
export type Graph={width:number;height:number;fps:number;frames:number;background:string;nodes:Node[];links?:Link[]};
function localRect(n:Node,t:number){
 let previous=n.rect,last=0;for(const p of n.poses??[]){if(!Number.isFinite(p.at)||p.at<=last||!inBounds(p.rect,1,1)||!Number.isFinite(p.duration??0)||(p.duration??0)<0||p.at-(p.duration??0)<last-1e-8)throw Error(`Invalid graph pose ${n.id}`);last=p.at;}
 for(const p of n.poses??[]){const start=p.at-(p.duration??0);if(t<start)return previous;if(t<p.at){const q=ease((t-start)/Math.max(1e-9,p.at-start));return {x:previous.x+(p.rect.x-previous.x)*q,y:previous.y+(p.rect.y-previous.y)*q,width:previous.width+(p.rect.width-previous.width)*q,height:previous.height+(p.rect.height-previous.height)*q};}previous=p.rect;}return previous;
}
export function graphFrame(g:Graph,frame:number){
 if(!Number.isInteger(frame)||frame<0||frame>=g.frames||!Number.isInteger(g.fps)||g.fps<1||g.width<=0||g.height<=0)throw Error('Invalid graph frame');const t=frame/g.fps,by=new Map(g.nodes.map(n=>[n.id,n]));if(by.size!==g.nodes.length)throw Error('Duplicate graph node');
 const memo=new Map<string,Node&{box:Bounds;visible:boolean}>(),visiting=new Set<string>();
 const resolve=(id:string):Node&{box:Bounds;visible:boolean}=>{const cached=memo.get(id);if(cached)return cached;const n=by.get(id);if(!n||visiting.has(id))throw Error(`Unknown/cyclic parent ${id}`);visiting.add(id);const parent=n.parent?resolve(n.parent):undefined;if(parent&&parent.kind!=='container')throw Error('Parent must be container');const p=parent?.box??{x:0,y:0,width:g.width,height:g.height};if(!inBounds(n.rect,1,1))throw Error(`Invalid local box ${id}`);const q=localRect(n,t),box={x:p.x+q.x*p.width,y:p.y+q.y*p.height,width:q.width*p.width,height:q.height*p.height};const visible=(!parent||parent.visible)&&t+1e-8>=(n.visibleAt??0)&&t<(n.hideAt??Infinity);const variants=n.variants?.filter(v=>v.at<=t+1e-8)??[];const variant=variants[variants.length-1];const out={...n,...variant,box,visible};visiting.delete(id);memo.set(id,out);return out;};
 const nodes=g.nodes.map(n=>resolve(n.id));const order=(n:Node):number=>n.parent?1+order(by.get(n.parent)!):0;nodes.sort((a,b)=>order(a)-order(b));
 const links=(g.links??[]).map(l=>{const a=resolve(l.from),b=resolve(l.to),visible=a.visible&&b.visible&&t>=(l.visibleAt??0)&&t<(l.hideAt??Infinity);const ac={x:a.box.x+a.box.width/2,y:a.box.y+a.box.height/2},bc={x:b.box.x+b.box.width/2,y:b.box.y+b.box.height/2};const forward=bc.x>=ac.x;const y=Math.max(a.box.y+a.box.height,b.box.y+b.box.height)+g.height*.025;const points=l.route==='below'?[{x:ac.x,y:a.box.y+a.box.height},{x:ac.x,y},{x:bc.x,y},{x:bc.x,y:b.box.y+b.box.height}]:[{x:forward?a.box.x+a.box.width:a.box.x,y:ac.y},{x:forward?b.box.x:b.box.x+b.box.width,y:bc.y}];const c=l.cycle;if(c&&(!Number.isInteger(c.count)||c.count<1||c.index<0||c.index>=c.count||c.step<=0))throw Error('Invalid cycle');const active=c?Math.floor(Math.max(0,t-c.at)/c.step)%c.count===c.index:false;return {...l,points,visible,color:active?(l.activeColor??'#ED6B23'):(l.color??'#D5D0C5')};});
 return {frame,nodes:nodes.filter(n=>n.visible),links:links.filter(l=>l.visible)};
}
export function graphSnapshot(g:Graph,frame:number,bindings:Record<string,string>={}):Snapshot{
 return {width:g.width,height:g.height,fps:g.fps,frame,objects:graphFrame(g,frame).nodes.map(n=>({id:n.id,kind:n.kind,box:n.box,asset:n.asset,binding:n.asset?bindings[n.asset]:undefined,sourceFrame:0,parent:n.parent,visible:true,representation:'graph-node',label:n.text}))};
}
export function graphAnchor(g:Graph,frame:number,id:string,u=.5,v=.5){const n=graphFrame(g,frame).nodes.find(n=>n.id===id);if(!n)throw Error(`Missing anchor ${id}`);return {x:(n.box.x+n.box.width*u)/g.width,y:(n.box.y+n.box.height*v)/g.height};}
