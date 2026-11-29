/** Browser scene director. The host owns genuine UI, semantic actions, and decoded media readiness.
 * Never infer layout from authored rectangles; measure the live application. */
import {ease,mix,interpolateBounds,inBounds} from './primitives.ts';
import {compileTimeline,revisionProgress} from '../timeline/model.ts';
import {compileConversation,conversationFrame} from '../activity/conversation.ts';
import schema from './app-demo.schema.json' with {type:'json'};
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

// The schema is the authored grammar. Keep validation local to the director so
// direct Node callers and the launcher enforce the same structural contract.
function schemaErrors(value,rule,path='$'){
 if(rule.$ref)return schemaErrors(value,rule.$ref.slice(2).split('/').reduce((v,k)=>v[k],schema),path);
 if(rule.oneOf&&rule.oneOf.filter(r=>!schemaErrors(value,r,path).length).length!==1)return [`${path}: expected exactly one supported form`];
 if(rule.anyOf&&!rule.anyOf.some(r=>!schemaErrors(value,r,path).length))return [`${path}: expected a supported form`];
 if(rule.not&&!schemaErrors(value,rule.not,path).length)return [`${path}: disallowed form`];
 const object=value!==null&&typeof value==='object'&&!Array.isArray(value);
 const types=rule.type===undefined?[]:Array.isArray(rule.type)?rule.type:[rule.type];
 const matches=t=>t==='object'?object:t==='array'?Array.isArray(value):t==='integer'?Number.isInteger(value):t==='number'?typeof value==='number'&&Number.isFinite(value):t==='null'?value===null:typeof value===t;
 if(types.length&&!types.some(matches))return [`${path}: invalid type`];
 if(rule.const!==undefined&&value!==rule.const)return [`${path}: invalid value`];
 if(rule.enum&&!rule.enum.includes(value))return [`${path}: invalid value`];
 if(typeof value==='number'&&((rule.minimum!==undefined&&value<rule.minimum)||(rule.maximum!==undefined&&value>rule.maximum)||(rule.exclusiveMinimum!==undefined&&value<=rule.exclusiveMinimum)))return [`${path}: outside range`];
 if(typeof value==='string'&&((rule.minLength!==undefined&&value.length<rule.minLength)||(rule.maxLength!==undefined&&value.length>rule.maxLength)||(rule.pattern&&!new RegExp(rule.pattern).test(value))))return [`${path}: invalid text`];
 if(Array.isArray(value)){
  if((rule.minItems!==undefined&&value.length<rule.minItems)||(rule.maxItems!==undefined&&value.length>rule.maxItems)||(rule.uniqueItems&&new Set(value.map(v=>JSON.stringify(v))).size!==value.length))return [`${path}: invalid array`];
  for(let i=0;i<value.length;i++){
   const itemRule=rule.prefixItems?.[i]??rule.items;
   if(itemRule===false)return [`${path}[${i}]: unexpected item`];
   if(itemRule&&typeof itemRule==='object'){const errors=schemaErrors(value[i],itemRule,`${path}[${i}]`);if(errors.length)return errors;}
  }
 }
 if(object){
  for(const key of rule.required??[])if(!own(value,key))return [`${path}.${key}: required`];
  for(const [key,item] of Object.entries(value)){
   const property=rule.properties&&own(rule.properties,key)?rule.properties[key]:rule.additionalProperties;
   if(property===false)return [`${path}.${key}: unknown key`];
   if(property&&typeof property==='object'){const errors=schemaErrors(item,property,`${path}.${key}`);if(errors.length)return errors;}
  }
 }
 return [];
}

/** Validate and compile the modern cue inputs. Workspace resolution for archive
 * and example references is owned by the downstream workspace loader. */
export function compileModernBrowserDemo(project,registry){
 for(const [index,revision] of (project?.timeline?.revisions??[]).entries())for(const clip of revision?.clips??[]){
  if(own(clip,'label'))throw Error(`Timeline revision ${index+1} clip ${clip.id}: label is unsupported by the App patch compiler`);
 }
 for(const action of project?.chat?.actions??[])if(action?.status==='running'&&own(action,'result'))throw Error(`Conversation action ${action.id}: a running cue cannot have a result`);
 const errors=schemaErrors(project,schema);
 check(!errors.length,'Invalid App demo: '+errors.join('; '));
 check(own(project,'poses'),'Expected modern App demo');
 const {workspace,fps,canvas,duration}=project,frames=Math.round(duration*fps);
 check(workspace?.seed?.config&&workspace.id,'Modern workspace must be resolved before compilation');
 const config=workspace.seed.config,sourceFps=config.output?.fps;
 check(integer(sourceFps,1)&&Array.isArray(config.clips)&&Array.isArray(config.tracks),'Invalid workspace timeline');
 const assets=workspace.seed.registry?.assets??{},ids=new Set(),trackIds=new Set(config.tracks.map(track=>track.id));
 for(const track of config.tracks)check(track.role===undefined||track.role==='output'||track.role==='source',`Invalid role for track ${track.id}`);
 const sourceTracks=new Set(config.tracks.filter(track=>track.role==='source').map(track=>track.id));
 check(trackIds.size===config.tracks.length,'Duplicate workspace track');
 const sourceDuration=clip=>{
  const speed=finite(clip.speed)&&clip.speed>0?clip.speed:1;
  if(finite(clip.hold)&&clip.hold>0)return clip.hold/speed;
  if(finite(clip.from)&&finite(clip.to)&&clip.to>clip.from)return (clip.to-clip.from)/speed;
  const fallback=assets[clip.asset]?.duration;
  if(finite(fallback)&&fallback>0)return fallback/speed;
  throw Error(`Clip ${clip.id} needs a positive App duration`);
 };
 const clips=config.clips.map(clip=>{
  check(typeof clip.id==='string'&&!ids.has(clip.id)&&trackIds.has(clip.track)&&finite(clip.at)&&clip.at>=0,'Invalid workspace clip');ids.add(clip.id);
  if(clip.asset!==undefined)check(own(assets,clip.asset),`Unknown asset ${clip.asset} for clip ${clip.id}`);
  const type=assets[clip.asset]?.type??'',kind=type.startsWith('video')?'video':type.startsWith('image')?'image':'label';
  if(kind!=='label'&&!sourceTracks.has(clip.track))check(typeof assets[clip.asset].file==='string'&&assets[clip.asset].file.trim().length>0,`Workspace clip ${clip.id}: media asset ${clip.asset} needs a file`);
  return {id:clip.id,track:clip.track,at:clip.at,duration:sourceDuration(clip),label:clip.label??clip.id,kind,...(kind==='label'?{}:{asset:clip.asset}),...(!project.timeline?.buildUp?{initiallyDocked:true}:{})};
 });
 const revisions=project.timeline?.revisions??[];
 const restoreFields=new Set(['id','track','at','clipType','asset','from','to','speed','hold','volume','x','y','width','height','fit','cropTop','cropBottom','cropLeft','cropRight','opacity','text','entrance','exit','continuous','transition','effects','params','pool_id','clip_order','source_uuid','generation','app','label']);
 if(project.timeline?.buildUp)for(const clip of config.clips){
  if((project.timeline.buildUp.initial??[]).includes(clip.id))continue;
  for(const key of Object.keys(clip))check(restoreFields.has(key),`Timeline buildUp clip ${clip.id}: ${key} cannot be restored by the App patch compiler`);
  check(!(finite(clip.hold)&&own(clip,'speed')),`Timeline buildUp clip ${clip.id}: hold with speed cannot be restored by the App patch compiler`);
  check(!(finite(clip.hold)&&(own(clip,'from')||own(clip,'to'))),`Timeline buildUp clip ${clip.id}: hold with trim cannot be restored by the App patch compiler`);
 }
 for(const [index,revision] of revisions.entries())for(const change of revision.clips){
  check(ids.has(change.id),`Timeline revision ${index+1}: unknown clip ${change.id}`);
  const source=config.clips.find(clip=>clip.id===change.id);
  if(change.duration!==undefined)check(!(finite(source.hold)&&own(source,'speed')),`Timeline revision ${index+1} clip ${change.id}: hold with speed cannot be trimmed by the App patch compiler`);
  if(change.asset!==undefined){
   check(own(assets,change.asset),`Timeline revision ${index+1} clip ${change.id}: unknown asset ${change.asset}`);
   const asset=assets[change.asset],type=asset?.type??'';
   if(!sourceTracks.has(source.track)&&(type.startsWith('video')||type.startsWith('image')))check(typeof asset.file==='string'&&asset.file.trim().length>0,`Timeline revision ${index+1} clip ${change.id}: media asset ${change.asset} needs a file`);
  }
 }
 const poseScript=compileBrowserPoses({fps,duration,poses:project.poses,accents:project.accents},registry);
 const chat=project.chat?compileConversation({...project.chat,fps,frames}):null;
 if(chat){const prompts=chat.messages.filter(message=>message.role==='user').sort((a,b)=>a.at-b.at);for(let i=1;i<prompts.length;i++)check(prompts[i].at>=prompts[i-1].at+prompts[i-1].duration,`Conversation message ${prompts[i].id}: overlapping composer prompts`);}
 let timeline=null;
 if(project.timeline){
  check(clips.length>0&&config.tracks.length>0,'Timeline script requires workspace clips and tracks');
  const states=new Map(clips.map(c=>[c.id,{at:c.at,duration:c.duration}]));
  let extent=Math.max(...clips.map(c=>c.at+c.duration));
  for(const revision of revisions){for(const change of revision.clips){const state=states.get(change.id);if(change.at!==undefined)state.at=change.at;if(change.duration!==undefined)state.duration=change.duration;}extent=Math.max(extent,...[...states.values()].map(c=>c.at+c.duration));}
  const available=frames/fps-1/fps;
  check(available>.3,'Timeline demo is too short');
  const assemblySeconds=Math.min(3.2,available),travelSeconds=Math.min(.85,assemblySeconds);
  timeline=compileTimeline({timelineDuration:Math.max(.25,extent),tracks:config.tracks.map(t=>({id:t.id,label:t.label??t.id})),clips,assemblySeconds,travelSeconds,...project.timeline},'assemble',1280,720,fps,frames);
 }
 const durationFrames=items=>Math.max(1,...items.filter(c=>!sourceTracks.has(c.track)).map(c=>Math.round(c.at*sourceFps)+Math.max(1,Math.round(c.duration*sourceFps))));
 const sourceFrames=durationFrames(clips);
 const bounds=timeline?Array.from({length:frames},(_,frame)=>durationFrames(sampleBrowserTimeline(timeline,frame,sourceFps).clips)):undefined;
 const reanchors=timeline?Array.from({length:frames},(_,frame)=>Boolean(browserTimelinePatch(timeline,frame,workspace))):undefined;
 const playback=compileBrowserPlayback({fps,frames,sourceFps,sourceFrames,bounds,reanchors,events:project.playback??[]});
 const firstMedia=clips.find(c=>c.asset),source={id:firstMedia?.asset??workspace.id,binding:firstMedia?.asset??workspace.id,fps:sourceFps,first:0,last:Math.max(...(bounds??[sourceFrames]))-1,rate:0};
 const beats=poseScript.poses.map((pose,index)=>{const start=index===0?0:pose.start,end=index+1<poseScript.poses.length?poseScript.poses[index+1].start:frames;return {id:`pose-${index+1}`,index,start,end,frames:end-start,move:pose.at-pose.start,view:`pose-${index+1}`,section:'',title:pose.title??'',detail:''};});
 return {kind:'modern',id:project.id,...(project.outputFile===undefined?{}:{outputFile:project.outputFile}),definition:project,fps,canvas,workspace,source,totalFrames:frames,poseScript,chat,timeline,playback,beats,actionDefaults:{}};
}
export function sampleModernBrowserDemo(project,frame){
 let conversation=project.chat?conversationFrame(project.chat,frame):[],draft='';
 const prompt=project.chat?.messages.find(message=>message.role==='user'&&frame/project.fps>=message.at&&frame/project.fps<message.at+message.duration);
 if(prompt){const item=conversation.find(item=>item.key===prompt.id&&item.kind==='message');draft=item?.turn.content??'';conversation=conversation.filter(item=>item.key!==prompt.id);}
 const pose=sampleBrowserPoses(project.poseScript,frame),transport=sampleBrowserPlayback(project.playback,frame);
 const current=pose.pose??project.poseScript.poses[0],previous=pose.previous??current,beat=project.beats[current.index];
 const view=value=>({layout:value.layout,panel:value.panel,lanes:value.lanes,preview:'standard',focus:pose.accents[0]?.target??'none'});
 return {frame,local:frame-beat.start,beat,previous:project.beats[previous.index],view:view(current),previousView:view(previous),actions:{},progress:pose.progress,sourceFrame:transport.sourceFrame,sourceTime:transport.sourceTime,pose,conversation,draft,timeline:project.timeline?sampleBrowserTimeline(project.timeline,frame,project.playback.sourceFps):null,patch:project.timeline?browserTimelinePatch(project.timeline,frame,project.definition.workspace):null,playback:transport};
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
 for(let i=0;i<marks.length;i++)for(let j=i+1;j<marks.length;j++){
  const a=marks[i],b=marks[j];
  check(a.end<=b.start||b.end<=a.start||a.target===b.target,`Spotlight cues ${a.index+1} (${a.target}) and ${b.index+1} (${b.target}) overlap`);
 }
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
export function compileBrowserPlayback({fps,frames,sourceFps,sourceFrames,bounds,reanchors,events=[]}){
 check(integer(fps,1)&&integer(frames,1)&&integer(sourceFps,1)&&integer(sourceFrames,1)&&Array.isArray(events)&&(!bounds||Array.isArray(bounds)&&bounds.length===frames&&bounds.every(n=>integer(n,1)))&&(!reanchors||Array.isArray(reanchors)&&reanchors.length===frames&&reanchors.every(value=>typeof value==='boolean')&&bounds),'Invalid playback clock');
 let previous=-1,previousTime=-1;
 const steps=events.map(event=>{
  check(event&&typeof event==='object'&&!Array.isArray(event),'Invalid playback event');
  const allowed=event.action==='seek'?['at','action','to']:['at','action'];
  check(Object.keys(event).every(k=>allowed.includes(k))&&['play','pause','seek'].includes(event.action),'Unknown playback event/key');
  check(finite(event.at)&&event.at>=0&&event.at<=(frames-1)/fps&&event.at>=previousTime,'Playback event past demo end or out of order');previousTime=event.at;
  const frame=Math.round(event.at*fps);
  check(frame<frames&&frame>=previous,'Playback events must be ordered');previous=frame;
  if(event.action==='seek')check(finite(event.to)&&event.to>=0&&Math.round(event.to*sourceFps)<(bounds?.[frame]??sourceFrames),'Invalid playback seek');
  return {...event,frame};
 });
 return {fps,frames,sourceFps,sourceFrames,...(bounds?{bounds}:{}),...(reanchors?{reanchors}:{}),events:steps};
}
export function sampleBrowserPlayback(clock,frame){
 check(integer(frame)&&frame<clock.frames,'Frame outside playback');
 if(clock.bounds)return sampleVariablePlayback(clock,frame);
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

// Each output step observes the current App timeline duration. The player
// holds its last presented frame on overshoot; shrinking a duration beneath the
// playhead uses the App's seek-to-last correction and starts a new epoch.
function sampleVariablePlayback(clock,frame){
 let sourceFrame=0,anchorSource=0,anchorFrame=0,playing=false;
 for(let step=0;step<=frame;step++){
  const limit=clock.bounds[step],previousLimit=step?clock.bounds[step-1]:limit;
  // The real player receives its RAF tick under the previously delivered
  // duration before this output step applies a timeline patch.
  if(playing){
   const predicted=anchorSource+elapsedSourceFrames(step,clock.fps,clock.sourceFps,1,PLAYER_CLOCK_ORIGIN,anchorFrame);
   if(predicted<previousLimit)sourceFrame=predicted;else playing=false;
  }
  if(sourceFrame>=limit){sourceFrame=limit-1;anchorSource=sourceFrame;anchorFrame=step;playing=false;}
  else if(step>0&&(limit!==previousLimit||clock.reanchors?.[step])&&playing){anchorSource=sourceFrame;anchorFrame=step;}
  for(const event of clock.events)if(event.frame===step){
   if(event.action==='seek'){sourceFrame=Math.round(event.to*clock.sourceFps);playing=false;anchorSource=sourceFrame;anchorFrame=step;}
   else if(event.action==='pause')playing=false;
   else if(!playing){if(sourceFrame===limit-1)sourceFrame=0;playing=true;anchorSource=sourceFrame;anchorFrame=step;}
  }
 }
 return {frame,sourceFrame,sourceTime:sourceFrame/clock.sourceFps,playing,events:clock.events.filter(e=>e.frame===frame)};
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
   if(model.buildUp&&!clip.initiallyDocked){const start=grid(at),end=grid(at+duration);check(end>start,'Timeline build-up collapses on workspace frame grid');at=start;duration=round4(end-start);}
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

/** Compute the public patch for a sequential sampled state. The App still
 * validates and applies it; repeat calls produce the same id and payload. */
export function browserTimelinePatch(model,frame,workspace){
 const fps=workspace?.seed?.config?.output?.fps,original=workspace?.seed?.config?.clips,assets=workspace?.seed?.registry?.assets??{};
 check(integer(fps,1)&&Array.isArray(original),'Invalid timeline workspace');
 const byId=new Map(original.map(clip=>[clip.id,clip]));
 check(byId.size===original.length&&model.clips.every(c=>byId.has(c.id))&&model.clips.length===original.length,'Timeline/workspace clip mismatch');
 const next=sampleBrowserTimeline(model,frame,fps);
 const previous=frame?sampleBrowserTimeline(model,frame-1,fps).clips:model.clips.map(c=>({id:c.id,track:c.track,at:c.at,duration:c.duration,asset:c.asset,label:c.label}));
 const before=new Map(previous.map(c=>[c.id,c])),after=new Map(next.clips.map(c=>[c.id,c])),operations=[];
 for(const old of previous)if(!after.has(old.id))operations.push({op:'clip.remove',target:old.id});
 for(const clip of next.clips){
  const old=before.get(clip.id),source=byId.get(clip.id);
  if(clip.asset!==undefined)check(Object.hasOwn(assets,clip.asset),'Unknown timeline asset '+clip.asset);
  if(!old){
   const {id,track,at,...metadata}=source;
   operations.push({op:'clip.add',target:id,payload:{track,at,...(source.clipType===undefined?{}:{clipType:source.clipType})}});
   if(Object.keys(metadata).length)operations.push({op:'clip.update',target:id,payload:metadata});
   continue;
  }
  if(clip.at!==old.at)operations.push({op:'clip.move',target:clip.id,payload:{at:clip.at}});
  const update={};
  if(clip.duration!==old.duration){
   const speed=Number.isFinite(source.speed)&&source.speed>0?source.speed:1;
   if(typeof source.hold==='number'||source.clipType==='hold')update.hold=clip.duration*speed;
   else{const from=Number.isFinite(source.from)?source.from:0;update.from=from;update.to=from+clip.duration*speed;}
  }
  if(clip.asset!==old.asset)update.asset=clip.asset;
  check(clip.label===old.label,`Clip ${clip.id}: label is unsupported by the App patch compiler`);
  if(Object.keys(update).length)operations.push({op:'clip.update',target:clip.id,payload:update});
 }
 return operations.length?{id:next.id,patch:{version:0,operations}}:null;
}

/** Legacy scripts have their own envelope: modern cues must never be silently
 * ignored just because views and beats are also present. */
export function assertLegacyBrowserDemoInput(project){
 for(const key of ['duration','poses','accents','chat','timeline','playback'])check(!own(project,key),`Legacy demo cannot contain modern cue ${key}`);
}

export function compileLegacyBrowserDemo(project,registry,{playerClock=false}={}){
 assertLegacyBrowserDemoInput(project);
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
 return own(project,'poses')?compileModernBrowserDemo(project,registry):compileLegacyBrowserDemo(project,registry,options);
}

export function sampleBrowserDemo(project,frame,epoch){
 if(project.kind==='modern')return sampleModernBrowserDemo(project,frame);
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
  if(project.kind==='modern')objects.push({id,kind:'container',box,visible:true,representation:'browser-dom'});
  else objects.push({id,kind:id==='player.media'?'video':'container',box,visible:true,sourceFrame:plan.sourceFrame,representation:'browser-dom',...(id==='player.media'?{asset:project.source.id,binding:project.source.binding}:{})});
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

// Preserve the legacy fixture's authored spotlight framing. Modern captures stay
// unscaled; their camera belongs to the sequence that uses the captured film.
function legacyCamera(focus,width,height){
 if(!focus)return {scale:1,x:0,y:0};
 const scale=mix(1,1.05,focus.opacity),b=focus.box;
 return {scale,x:Math.max(width*(1-scale),Math.min(0,width/2-(b.x+b.width/2)*scale)),y:Math.max(height*(1-scale),Math.min(0,height/2-(b.y+b.height/2)*scale))};
}

/** Sequential capture from one already-mounted host. It is responsible for actual
 * seek/pixel readiness; the director rejects missing anchors or changed identities.
 * No frame is saved before the observation passes. */
export async function captureBrowserDemo(project,host,{onFrame=()=>{}}={}){
 let identity=null,previousBox=null,lastBox=null,lastFocus=null;const records=[];
 for(let frame=0;frame<project.totalFrames;frame++){
  const plan=sampleBrowserDemo(project,frame);
  if(plan.local===0||(project.kind==='modern'&&lastFocus!==plan.view.focus))previousBox=lastBox;
  await host.apply(plan);
  const observed=await host.observe(plan);
  const snapshot=browserSnapshot(project,plan,observed);
  const key=JSON.stringify([observed.workspace,observed.player]);
  if(identity===null)identity=key;check(identity===key,'Workspace or player remounted at '+frame);
  const nextBox=plan.view.focus==='none'?null:observed.anchors[plan.view.focus];
  check(plan.view.focus==='none'||nextBox,'Missing focus anchor '+plan.view.focus);
  const focus=project.kind==='modern'?(nextBox?{box:nextBox,opacity:1}:null):browserFocus(plan,previousBox,nextBox),camera=project.kind==='modern'?{scale:1,x:0,y:0}:legacyCamera(focus,snapshot.width,snapshot.height);
  await host.capture({plan,snapshot,focus,camera});
  lastBox=nextBox;lastFocus=plan.view.focus;const record={frame,beat:plan.beat.id,sourceFrame:observed.sourceFrame,snapshot,focus,camera};records.push(record);await onFrame(record);
 }
 return {frames:records.length,identity:JSON.parse(identity),records};
}
