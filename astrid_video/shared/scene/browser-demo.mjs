/** Browser scene director. The host owns genuine UI, semantic actions, and decoded media readiness.
 * Never infer layout from authored rectangles; measure the live application. */
import {ease,mix,interpolateBounds,inBounds} from './primitives.ts';
import {revisionProgress} from '../timeline/model.ts';
const integer=(n,min=0)=>Number.isInteger(n)&&n>=min;
const finite=Number.isFinite;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const own=(object,key)=>Object.hasOwn(object,key);

/** A fixed monotonic origin keeps the player's subtraction and this oracle identical. */
export const PLAYER_CLOCK_ORIGIN = 2 ** 32;
/** Mirror the pinned Remotion Player's elapsed-time calculation. */
export function elapsedSourceFrames(frame, outputFps, sourceFps, rate, origin=PLAYER_CLOCK_ORIGIN, anchorFrame=0) {
 const elapsed = (origin + frame * 1000 / outputFps) - (origin + anchorFrame * 1000 / outputFps);
 return Math.floor((elapsed * rate) / (1000 / sourceFps));
}

/** Compile the modern pose and spotlight grammar without assuming a workspace
 * loader or a playback clock. Pose `at` is the arrival time, as in Living
 * Composition; the transition starts before that arrival. */
export function compileBrowserPoses({fps,duration,poses,accents=[]},registry){
 check(integer(fps,1)&&finite(duration)&&duration>0,'Invalid demo duration/fps');
 const frames=Math.round(duration*fps);
 check(frames>0&&Array.isArray(poses)&&poses.length>0&&Array.isArray(accents),'Invalid poses/accents');
 const keys=(value,allowed,label)=>check(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k)),'Unknown or invalid '+label+' key');
 const time=(value,label)=>{check(finite(value)&&value>=0&&value<=(frames-1)/fps,'Invalid '+label+' time');const frame=Math.round(value*fps);check(frame<frames,'Invalid '+label+' time');return frame;};
 const compiled=poses.map((pose,index)=>{
  keys(pose,['at','name','layout','panel','lanes','transition','title'],'pose');
  const at=time(pose.at,'pose');
  check(!index||at>Math.round(poses[index-1].at*fps),'Pose arrivals must increase by at least one frame');
  check((pose.name===undefined||typeof pose.name==='string'&&pose.name.length>0)&&(pose.title===undefined||typeof pose.title==='string'&&pose.title.length>0),'Invalid pose name/title');
  check(registry.layouts.includes(pose.layout)&&registry.panels.includes(pose.panel)&&Array.isArray(pose.lanes)&&new Set(pose.lanes).size===pose.lanes.length&&pose.lanes.every(lane=>registry.lanes.includes(lane)),'Unknown module in pose');
  let length=Math.round(.8*fps);
  if(pose.transition!==undefined){keys(pose.transition,['duration'],'transition');check(finite(pose.transition.duration)&&pose.transition.duration>=0,'Invalid transition duration');length=Math.round(pose.transition.duration*fps);}
  const start=Math.max(0,at-length);
  check(!index||start>=Math.round(poses[index-1].at*fps),'Pose transition overlaps preceding arrival');
  return {...pose,name:pose.name??`Pose ${index+1}`,at,start,index};
 });
 const marks=accents.map((accent,index)=>{
  keys(accent,['at','target','effect','duration'],'accent');
  const start=time(accent.at,'accent');
  check(accent.effect==='spotlight'&&registry.anchors.includes(accent.target),'Unknown accent or anchor');
  check(finite(accent.duration)&&accent.duration>0&&accent.at+accent.duration<=duration+1e-9,'Invalid accent duration');
  const end=start+Math.max(1,Math.round(accent.duration*fps));
  check(end<=frames,'Accent extends past demo');
  return {...accent,start,end,index};
 });
 return {fps,frames,poses:compiled,accents:marks};
}

/** Sample by frame without mutable animation state. */
export function sampleBrowserPoses(script,frame){
 check(integer(frame)&&frame<script.frames,'Frame outside demo');
 let index=0;
 for(let i=1;i<script.poses.length;i++){if(frame<script.poses[i].start)break;index=i;}
 const pose=script.poses[index],previous=index?script.poses[index-1]:null;
 if(frame<pose.start)return {frame,pose:null,previous:null,progress:0,accents:script.accents.filter(a=>frame>=a.start&&frame<a.end)};
 const progress=pose.at===pose.start?1:ease((frame-pose.start)/(pose.at-pose.start));
 return {frame,pose,previous,progress,accents:script.accents.filter(a=>frame>=a.start&&frame<a.end)};
}

/** Compile transport events onto output frames. An authored seek pauses the App
 * and begins a new clock epoch; play may be authored at the same frame. */
export function compileBrowserPlayback({fps,frames,sourceFps,sourceFrames,events=[]}){
 check(integer(fps,1)&&integer(frames,1)&&integer(sourceFps,1)&&integer(sourceFrames,1)&&Array.isArray(events),'Invalid playback clock');
 let previous=-1,previousTime=-1;
 const steps=events.map(event=>{
  check(event&&typeof event==='object'&&!Array.isArray(event),'Invalid playback event');
  const allowed=event.action==='seek'?['at','action','to']:['at','action'];
  check(Object.keys(event).every(k=>allowed.includes(k))&&['play','pause','seek'].includes(event.action),'Unknown playback event/key');
  check(finite(event.at)&&event.at>=0&&event.at<=(frames-1)/fps&&event.at>=previousTime,'Playback event past demo end or out of order');previousTime=event.at;
  const frame=Math.round(event.at*fps);
  check(frame<frames&&frame>=previous,'Playback events must be ordered');previous=frame;
  if(event.action==='seek')check(finite(event.to)&&event.to>=0&&Math.round(event.to*sourceFps)<sourceFrames,'Invalid playback seek');
  return {...event,frame};
 });
 return {fps,frames,sourceFps,sourceFrames,events:steps};
}
export function sampleBrowserPlayback(clock,frame){
 check(integer(frame)&&frame<clock.frames,'Frame outside playback');
 let sourceFrame=0,anchorFrame=0,playing=false;
 const at=to=>{
  if(!playing)return {sourceFrame,playing:false};
  const predicted=step=>sourceFrame+elapsedSourceFrames(step,clock.fps,clock.sourceFps,1,PLAYER_CLOCK_ORIGIN,anchorFrame);
  const raw=predicted(to);
  if(raw<clock.sourceFrames)return {sourceFrame:raw,playing:true};
  // The Player pauses on overshoot without presenting the out-of-range frame.
  // Find its last presented output step, which can be before the last source
  // frame when output and source rates differ.
  let lo=anchorFrame,hi=to;
  while(lo+1<hi){const mid=Math.floor((lo+hi)/2);if(predicted(mid)<clock.sourceFrames)lo=mid;else hi=mid;}
  return {sourceFrame:predicted(lo),playing:false};
 };
 for(const event of clock.events){
  if(event.frame>frame)break;
  const now=at(event.frame);
  if(event.action==='play'&&now.playing)continue;
  if(event.action==='pause'&&!now.playing){sourceFrame=now.sourceFrame;playing=false;anchorFrame=event.frame;continue;}
  sourceFrame=now.sourceFrame;playing=now.playing;anchorFrame=event.frame;
  if(event.action==='play'){
   if(sourceFrame===clock.sourceFrames-1)sourceFrame=0;
   playing=true;
  }else if(event.action==='pause')playing=false;
  else{sourceFrame=Math.round(event.to*clock.sourceFps);playing=false;}
 }
 const now=at(frame);
 return {frame,sourceFrame:now.sourceFrame,sourceTime:now.sourceFrame/clock.sourceFps,playing:now.playing,events:clock.events.filter(e=>e.frame===frame)};
}

/** Project a compiled Timeline Assembly revision onto the App's timeline grid.
 * The illustration's rounded pixel boxes are deliberately not used as timing.
 * The phase is part of identity so a later revision can return to an earlier
 * state without colliding with the App's already-applied patch id. */
export function sampleBrowserTimeline(model,frame,workspaceFps){
 check(integer(frame)&&frame<model.frames&&finite(workspaceFps)&&workspaceFps>0,'Invalid timeline sample');
 const round4=n=>Math.round(n*10000)/10000;
 const grid=n=>round4(Math.round(n*workspaceFps)/workspaceFps);
 const stateAt=sample=>{
  const seconds=sample/model.fps;let phase=0;
  const clips=model.clips.filter(c=>!model.buildUp||c.initiallyDocked||seconds+1e-9>=c.arrival).map(clip=>{
   let at=clip.at,duration=clip.duration,asset=clip.asset,label=clip.label;
   for(let i=0;i<model.compiledRevisions.length;i++){
    const rev=model.compiledRevisions[i],change=rev.changes[clip.id];
    const progress=revisionProgress(seconds,rev);if(progress===null)break;
    phase=Math.max(phase,i+1);
    if(!change)continue;
    const authored=rev.clips.find(item=>item.id===clip.id),p=ease(progress);
    const moved=p>0&&own(authored,'at')&&at!==change.at;
    const trimmed=p>0&&own(authored,'duration')&&duration!==change.duration;
    const nextAt=moved?mix(at,change.at,p):at;
    const nextDuration=trimmed?mix(duration,change.duration,p):duration;
    if(trimmed){const start=grid(nextAt),end=grid(nextAt+nextDuration);check(end>start,'Timeline edit collapses on workspace frame grid');at=start;duration=round4(end-start);}
    else if(moved)at=grid(nextAt);
    if(p>=1){asset=change.asset;label=change.label;}
    if(p<1)break;
   }
   return {id:clip.id,track:clip.track,at,duration,asset,label};
  });
  return {clips,phase};
 };
 const current=stateAt(frame),state=JSON.stringify(current.clips);let phase=current.phase;
 // Adjacent revisions begin at their predecessor's final state; carry that
 // state's identity across the boundary instead of issuing another patch.
 while(phase>0){
  const start=Math.max(0,Math.ceil(model.compiledRevisions[phase-1].at*model.fps-1e-7));
  const boundary=stateAt(start);
  if(JSON.stringify(boundary.clips)!==state)break;
  const progress=revisionProgress(start/model.fps,model.compiledRevisions[phase-1]);
  // A revision between output frames can already change the first sampled
  // state. In that case it belongs to the new epoch, not the previous one.
  if(progress!==null&&progress>0&&start>0&&JSON.stringify(stateAt(start-1).clips)!==state)break;
  phase--;

 }
 return {frame,clips:current.clips,id:`timeline:${phase}:${state}`};
}

export function compileLegacyBrowserDemo(project,registry,{playerClock=false}={}){
 const {fps,canvas,workspace,views,beats,source}=project;
 check(integer(fps,1)&&integer(canvas.width,1)&&integer(canvas.height,1)&&workspace.id,'Invalid canvas/workspace');
 check(source.id&&source.binding&&integer(source.fps,1)&&integer(source.first)&&integer(source.last)&&source.first<=source.last&&finite(source.rate)&&source.rate>=0,'Invalid source clock');
 for(const [id,view] of Object.entries(views)){
  check(registry.panels.includes(view.panel)&&registry.previews.includes(view.preview)&&registry.layouts.includes(view.layout)&&Array.isArray(view.lanes)&&new Set(view.lanes).size===view.lanes.length&&view.lanes.every(x=>registry.lanes.includes(x)),'Unknown module in '+id);
  check(view.focus==='none'||registry.anchors.includes(view.focus),'Unknown anchor in '+id);
 }
 let cursor=0;const ids=new Set();const steps=beats.map((beat,index)=>{
  check(beat.id&&!ids.has(beat.id)&&own(views,beat.view)&&integer(beat.frames,1)&&integer(beat.move)&&beat.move<beat.frames,'Invalid beat '+beat.id);ids.add(beat.id);
  const actions=new Set();for(const a of beat.actions??[]){
   check(own(registry.actions,a.target)&&!actions.has(a.target)&&[a.from,a.to].every(finite)&&integer(a.start)&&integer(a.end)&&a.start<a.end&&a.end<beat.frames,'Invalid action '+a.target);actions.add(a.target);
   const rule=registry.actions[a.target];check(a.from>=rule.min&&a.from<=rule.max&&a.to>=rule.min&&a.to<=rule.max,'Action outside domain '+a.target);
  }
  const result={...beat,index,start:cursor,end:cursor+beat.frames};cursor=result.end;return result;
 });check(cursor>0,'Empty project');
 check(source.first+(playerClock?elapsedSourceFrames(cursor-1,fps,source.fps,source.rate):Math.floor((cursor-1)*source.rate*source.fps/fps))<=source.last,'Presentation exceeds source extent');
 return {...project,...(playerClock?{playerClock:true}:{}),beats:steps,totalFrames:cursor,actionDefaults:Object.fromEntries(Object.entries(registry.actions).map(([id,r])=>[id,r.default]))};
}

/** Keep legacy views/beats as their own input adapter until the remaining modern
 * workspace, timeline and playback contracts are integrated. */
export function compileBrowserDemo(project,registry,options={}){
 return compileLegacyBrowserDemo(project,registry,options);
}

export function sampleBrowserDemo(project,frame,epoch){
 check(integer(frame)&&frame<project.totalFrames,'Frame outside demo');
 const beat=project.beats.find(b=>frame<b.end),local=frame-beat.start,previous=project.beats[Math.max(0,beat.index-1)];
 const actions={...project.actionDefaults};for(const a of beat.actions??[])actions[a.target]=mix(a.from,a.to,ease((local-a.start)/(a.end-a.start)));
 const sourceFrame=project.playerClock ? (epoch?.sourceFrame ?? project.source.first)+elapsedSourceFrames(frame,project.fps,project.source.fps,project.source.rate,PLAYER_CLOCK_ORIGIN,epoch?.outputFrame ?? 0) : project.source.first+Math.floor(frame*project.source.rate*project.source.fps/project.fps);
 return {frame,local,beat,previous,view:project.views[beat.view],previousView:project.views[previous.view],actions,progress:beat.move?ease(local/beat.move):1,sourceFrame,sourceTime:sourceFrame/project.source.fps};
}

/** Project actual measured semantic objects into the existing Snapshot shape. */
export function browserSnapshot(project,plan,observation){
 check(observation.sourceFrame===plan.sourceFrame,'Observed source frame mismatch');
 check(observation.ready===true&&observation.workspace&&observation.player,'Missing live workspace/player readiness');
 const {width,height}=project.canvas;const objects=[];
 for(const [id,box] of Object.entries(observation.anchors)){
  check(inBounds(box,width,height),'Invalid live anchor '+id);
  objects.push({id,kind:id==='player.media'?'video':'container',box,visible:true,sourceFrame:plan.sourceFrame,representation:'browser-dom',...(id==='player.media'?{asset:project.source.id,binding:project.source.binding}:{})});
 }
 check(objects.some(o=>o.id==='player.media'),'Missing live player anchor');
 return {width,height,fps:project.fps,frame:plan.frame,objects};
}

/** Travel between measured endpoints; no offscreen/zero-size fake targets. */
export function browserFocus(plan,previousBox,nextBox){
 const p=plan.progress;
 if(previousBox&&nextBox)return {box:interpolateBounds(previousBox,nextBox,p),opacity:1};
 if(nextBox)return {box:nextBox,opacity:p};
 if(previousBox)return {box:previousBox,opacity:1-p};
 return null;
}

/** Modest camera reframing derived from the spotlight and real viewport. The host
 * may composite it editorially; never resize/recreate app chrome to achieve a zoom. */
export function browserCamera(focus,width,height,maxZoom=1.05){
 if(!focus)return {scale:1,x:0,y:0};
 const scale=mix(1,maxZoom,focus.opacity),b=focus.box;
 return {scale,x:Math.max(width*(1-scale),Math.min(0,width/2-(b.x+b.width/2)*scale)),y:Math.max(height*(1-scale),Math.min(0,height/2-(b.y+b.height/2)*scale))};
}

/** Sequential capture from one already-mounted host. It is responsible for actual
 * seek/pixel readiness; the director rejects missing anchors or changed identities.
 * No frame is saved before the observation passes. */
export async function captureBrowserDemo(project,host,{onFrame=()=>{}}={}){
 let identity=null,previousBox=null,lastBox=null;const records=[];
 for(let frame=0;frame<project.totalFrames;frame++){
  const plan=sampleBrowserDemo(project,frame);
  if(plan.local===0)previousBox=lastBox;
  await host.apply(plan);
  const observed=await host.observe(plan);
  const snapshot=browserSnapshot(project,plan,observed);
  const key=JSON.stringify([observed.workspace,observed.player]);
  if(identity===null)identity=key;check(identity===key,'Workspace or player remounted at '+frame);
  const nextBox=plan.view.focus==='none'?null:observed.anchors[plan.view.focus];
  check(plan.view.focus==='none'||nextBox,'Missing focus anchor '+plan.view.focus);
  const focus=browserFocus(plan,previousBox,nextBox),camera=browserCamera(focus,snapshot.width,snapshot.height);
  await host.capture({plan,snapshot,focus,camera});
  lastBox=nextBox;const record={frame,beat:plan.beat.id,sourceFrame:observed.sourceFrame,snapshot,focus,camera};records.push(record);await onFrame(record);
 }
 return {frames:records.length,identity:JSON.parse(identity),records};
}
