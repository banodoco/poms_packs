import {readTimelineArchive} from '@/app/demo/index.tsx';
import {PUBLIC_ASTRID_ELEMENT_HOST} from '@/pages/Home/astrid-public-host.tsx';
import {BUILTIN_CLIP_TYPES} from '@/sdk/video/timeline/clipTypes.ts';
import {canonicalizeTimelinePair} from '@/tools/video-editor/lib/timeline-domain.ts';
import {projectOutputTimelineConfig} from '@/tools/video-editor/data/timelineOutputProjection.ts';
import {entranceEffects,exitEffects,continuousEffects,resolvePreviewAnimationReference} from '@/tools/video-editor/effects/index.tsx';
import {resolveTransition} from '@/tools/video-editor/transitions/catalog.ts';
import {transitionReferenceId} from '@/tools/video-editor/lib/transition-reference.ts';
import {getClipTimelineDuration,getClipDurationInFrames,secondsToFrames} from '@/tools/video-editor/lib/config-utils.ts';
import {LIGHT_STUDY_PUBLIC_EXAMPLE} from '@/pages/Home/content/light-study-v1/public-example.ts';
let archive:Awaited<ReturnType<typeof readTimelineArchive>>;
Object.assign(window, {astridWorkspaceLoader:{
 analyze(workspace:any){
  const authoredSourceTracks=new Set((workspace.seed.config.tracks??[]).filter((t:any)=>t.role==='source').map((t:any)=>t.id));
  for(const clip of workspace.seed.config.clips){if(!authoredSourceTracks.has(clip.track)&&clip.transition){const id=transitionReferenceId(clip.transition);if(!id||!resolveTransition(id))throw Error(`Clip ${clip.id} has unavailable transition ${id}`);}}
  const {config,registry}=canonicalizeTimelinePair(workspace.seed.config,workspace.seed.registry??{assets:{}});
  const output=projectOutputTimelineConfig({...config,registry:registry.assets}).config;
  const fps=config.output.fps;for(const clip of output.clips){
   if(clip.elementRef){const r=clip.elementRef;const known=PUBLIC_ASTRID_ELEMENT_HOST.descriptors.some(e=>e.id===r.id&&e.kind===r.kind&&e.packId===r.packId&&e.revision===r.revision);if(!known||!PUBLIC_ASTRID_ELEMENT_HOST.resolveComponent(r.id,r.kind,r.packId,r.revision))throw Error(`Clip ${clip.id} has unavailable element ${r.id}`);}
   else if(clip.clipType&&clip.clipType!=='image'&&!(BUILTIN_CLIP_TYPES as readonly string[]).includes(clip.clipType)&&!PUBLIC_ASTRID_ELEMENT_HOST.resolveComponent(clip.clipType,'effect')&&!PUBLIC_ASTRID_ELEMENT_HOST.sequenceRegistry[clip.clipType])throw Error(`Clip ${clip.id} has unavailable kind ${clip.clipType}`);
   const builtins={...entranceEffects,...exitEffects,...continuousEffects};
   for(const phase of ['entrance','exit'] as const){const effect=clip[phase];if(!effect)continue;try{resolvePreviewAnimationReference(effect,phase,fps);}catch(error){const id=effect.id??effect.type;if(!Object.hasOwn(builtins,id)||String(error).includes('phase '))throw Error(`Clip ${clip.id} has unavailable ${phase} ${id}`);}}
   if(clip.continuous&&!Object.hasOwn(builtins,clip.continuous.type))throw Error(`Clip ${clip.id} has unavailable continuous effect ${clip.continuous.type}`);
   if(clip.effects){for(const entry of (Array.isArray(clip.effects)?clip.effects:[clip.effects]))for(const key of Object.keys(entry))if(!['fade_in','fade_out'].includes(key))throw Error(`Clip ${clip.id} has unavailable effect ${key}`);}
  }
  return {tracks:config.tracks,clips:config.clips.map((c:any)=>({id:c.id,track:c.track,start:c.at??0,duration:getClipTimelineDuration(c),asset:c.asset??null})),durationFrames:Math.max(1,...output.clips.map((c:any)=>secondsToFrames(c.at,fps)+getClipDurationInFrames(c,fps)))};
 },
 example(){const e=LIGHT_STUDY_PUBLIC_EXAMPLE;return {id:e.timelineId,projectName:e.metadata.title,timelineId:e.timelineId,timelineName:e.metadata.title,seed:{config:e.timeline,registry:e.assetRegistry}};},
 async archive(){const input=document.querySelector<HTMLInputElement>('#archive')!;if(!input.files?.[0])throw Error('No archive selected');archive=await readTimelineArchive(input.files[0]);return {timeline:archive.timeline,manifest:archive.manifest,transcripts:archive.transcripts,media:archive.media};},
 async chunk(digest:string,offset:number,size:number){const entry=archive.entries.find(item=>item.name===`media/${digest}`);if(!entry)throw Error(`Missing media ${digest}`);const bytes=new Uint8Array(await entry.blob.slice(offset,offset+size).arrayBuffer());let out='';for(const byte of bytes)out+=String.fromCharCode(byte);return btoa(out);},
}});
