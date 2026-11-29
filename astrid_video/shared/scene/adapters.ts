/** Domain frame plans projected into the same resolved object contract. */
import type {Bounds} from './primitives.ts';
import type {ObjectState,Snapshot} from './objects.ts';
import {compileActivity,activityFrame,type ActivitySettings} from '../activity/model.ts';
import {compileTimeline,timelineFrame,type Settings,type Mode} from '../timeline/model.ts';
import {compile} from '../composition/compile.ts';
import {framePlan} from '../composition/engine.ts';
import type {Composition,Compiled} from '../composition/types.ts';
import {compileSequence,sequenceFrame,type Sequence} from '../sequence/model.ts';
import {graphSnapshot,type Graph} from './graph.ts';
export type SceneSource={engine:'activity';params:ActivitySettings}|{engine:'timeline';params:Settings;mode:Mode}|{engine:'composition';params:Composition}|{engine:'sequence';params:Sequence}|{engine:'graph';params:Graph & {mediaBindings?:Record<string,string>}};
const offset=(b:Bounds,x:number,y:number):Bounds=>({...b,x:b.x+x,y:b.y+y});
export function compositionSnapshot(c:Compiled,frame:number):Snapshot{
 const f=framePlan(c,frame);const objects:ObjectState[]=f.layers.map(l=>({id:l.id,kind:l.content.kind,box:l.box,asset:l.content.asset,binding:l.content.asset?c.input.mediaBindings?.[l.content.asset]:undefined,sourceFrame:l.sourceFrame+Math.round((l.content.sourceStart??0)*c.fps),visible:l.reveal.progress===1,representation:'composition-card',label:l.content.text}));
 return {width:c.width,height:c.height,fps:c.fps,frame,objects};
}
export function snapshot(source:SceneSource,width:number,height:number,fps:number,frames:number,frame:number):Snapshot{
 if(![width,height,fps,frames,frame].every(Number.isInteger)||width<1||height<1||fps<1||frames<1||frame<0||frame>=frames)throw Error('Invalid snapshot clock');
 if(source.engine==='graph'){const g=source.params;if(g.width!==width||g.height!==height||g.fps!==fps||g.frames!==frames)throw Error('Graph canvas/clock mismatch');return graphSnapshot(g,frame,g.mediaBindings);}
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
