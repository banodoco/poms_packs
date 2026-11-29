import {unsupportedStandaloneAnimation,unsupportedNestedMediaEffect} from './readiness-policy.mjs';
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
const effectModules=import.meta.glob<{extensions?:readonly unknown[]}>('./demos/*/effects.tsx');
Object.assign(window, {astridWorkspaceLoader:{
 validateManifest(elements:any[],bundle:any){
  const descriptors=PUBLIC_ASTRID_ELEMENT_HOST.descriptors as readonly any[],seen=new Set<string>(),declared:any[]=[];
  for(const row of elements){
   if(!row||typeof row!=='object'||typeof row.packId!=='string'||typeof row.kind!=='string'||!row.kind||typeof row.id!=='string'||!row.id||(row.pinned!==undefined&&typeof row.pinned!=='boolean')||(row.revision!=null&&typeof row.revision!=='string')||(!row.packId&&row.pinned!==false))throw Error('Invalid archive element inventory row');
   const key=`${row.packId}:${row.kind}:${row.id}`;if(seen.has(key))throw Error(`Duplicate archive element ${row.id}`);seen.add(key);
   const descriptor=descriptors.find(d=>d.id===row.id&&d.kind===row.kind&&(!row.packId||d.packId===row.packId));
   let available=!!descriptor;
   if(!available&&!row.packId&&!row.pinned){
    if(row.kind==='transition')available=!!resolveTransition(row.id);
    if(row.kind==='effect')available=(BUILTIN_CLIP_TYPES as readonly string[]).includes(row.id)||!!PUBLIC_ASTRID_ELEMENT_HOST.resolveComponent(row.id,'effect')||Object.prototype.hasOwnProperty.call(PUBLIC_ASTRID_ELEMENT_HOST.sequenceRegistry,row.id);
    if(row.kind==='animation'){available=Object.prototype.hasOwnProperty.call({...entranceEffects,...exitEffects,...continuousEffects},row.id);if(!available)for(const phase of ['entrance','exit'] as const)try{resolvePreviewAnimationReference({id:row.id},phase,24);available=true;}catch{}}
   }
   if(!available)throw Error(`Unavailable archive element ${row.id}`);
   if(row.pinned&&(!row.revision||descriptor.revision!==row.revision))throw Error(`Unavailable pinned revision for ${row.id}`);
   declared.push({packId:row.packId,kind:row.kind,id:row.id,pinned:!!row.pinned,revision:row.pinned?row.revision:''});
  }
  const actual=new Map<string,any>();const kinds:any={effects:'effect',animations:'animation',transitions:'transition'};
  const add=(ref:any)=>{if(!ref||typeof ref.id!=='string'||!ref.id)return;const kind=kinds[ref.kind]??ref.kind??'effect';const descriptor=descriptors.find(d=>d.kind===kind&&d.id===ref.id&&(!ref.packId||d.packId===ref.packId));const packId=ref.packId??ref.pack_id??descriptor?.packId??'';const key=`${packId}:${kind}:${ref.id}`,pinned=!!ref.revision,row={packId,kind,id:ref.id,pinned,revision:pinned?ref.revision:''};const old=actual.get(key);if(old?.pinned&&pinned&&old.revision!==row.revision)throw Error(`Conflicting pinned revisions for ${ref.id}`);if(!old||pinned&&!old.pinned)actual.set(key,row);};
  const media=new Set(['media','hold','text','effect-layer','video','audio','image','shot','solid','group']);
  const visit=(clip:any)=>{const ref='elementRef' in clip?clip.elementRef:clip.element_ref;if(('elementRef' in clip||'element_ref' in clip)&&(!ref||typeof ref!=='object'||Array.isArray(ref)||['id','kind','revision'].some(key=>typeof ref[key]!=='string'||!ref[key])))throw Error('Malformed element reference');if(ref)add(ref);if(typeof clip.clipType==='string'&&!media.has(clip.clipType)&&clip.clipType!==ref?.id)add({kind:'effect',id:clip.clipType});for(const field of ['entrance','exit','continuous','animations','transition']){const values=Array.isArray(clip[field])?clip[field]:[clip[field]];for(const value of values){if(typeof value==='string')add({kind:field==='transition'?'transition':'animation',id:value});else if(value&&typeof value==='object'){add({...value,kind:field==='transition'?'transition':'animation',id:value.id??value.type});if(field!=='transition')for(const child of Object.values(value))if(child&&typeof child==='object'&&(child as any).id)add({...child,kind:'animation'});}}}};
  const walk=(value:any)=>{if(!value||typeof value!=='object')return;if(Array.isArray(value)){value.forEach(walk);return;}const isClip=['clipType','elementRef','element_ref'].some(k=>k in value);if(isClip)visit(value);else for(const field of ['entrance','exit','continuous','animations','transition'])if(field in value)visit({[field]:value[field]});Object.values(value).forEach(walk);};walk(bundle);
  const unmatched=[...declared];for(const row of actual.values()){const i=unmatched.findIndex(d=>d.kind===row.kind&&d.id===row.id&&d.pinned===row.pinned&&(!row.packId||d.packId===row.packId)&&(!row.pinned||d.revision===row.revision));if(i<0)throw Error(`Archive element inventory differs for ${row.id}`);unmatched.splice(i,1);}if(unmatched.length)throw Error(`Archive has surplus element ${unmatched[0].id}`);
 },
 async hasEffectsExtensions(id:string){const load=effectModules[`./demos/${id}/effects.tsx`];return load?Boolean((await load()).extensions?.length):false;},
 analyze(workspace:any,options:any={}){
  const authoredSourceTracks=new Set((workspace.seed.config.tracks??[]).filter((t:any)=>t.role==='source'||t.kind==='audio').map((t:any)=>t.id));
  for(const clip of workspace.seed.config.clips){if(authoredSourceTracks.has(clip.track)||clip.enabled===false||clip.active===false||clip.disabled||clip.hidden||clip.deleted)continue;
   const ref=clip.elementRef;
   if(ref?.kind==='animation'&&unsupportedStandaloneAnimation(ref.id))throw Error(`Clip ${clip.id}: standalone animation ${ref.id} has an App registry render error`);
   const effectId=ref?.kind==='effect'?ref.id:clip.clipType;
   if(unsupportedNestedMediaEffect(effectId))throw Error(`Clip ${clip.id}: effect ${effectId} lacks media readiness markers`);
   if('element_ref' in clip)throw Error(`Clip ${clip.id} has unsupported element_ref; use elementRef`);
   if('elementRef' in clip){const ref='elementRef' in clip?clip.elementRef:clip.element_ref;if(!ref||typeof ref!=='object'||Array.isArray(ref)||['id','kind','revision'].some(key=>typeof ref[key]!=='string'||!ref[key]))throw Error(`Clip ${clip.id} has malformed element reference`);}
   if(clip.transition){const id=transitionReferenceId(clip.transition);if(!id||!resolveTransition(id))throw Error(`Clip ${clip.id} has unavailable transition ${id}`);}
   if(clip.animations&&(Array.isArray(clip.animations)?clip.animations.length:true))throw Error(`Clip ${clip.id} has unsupported animations`);
   if(clip.effects)for(const entry of (Array.isArray(clip.effects)?clip.effects:[clip.effects]))for(const key of Object.keys(entry))if(!['fade_in','fade_out'].includes(key))throw Error(`Clip ${clip.id} has unavailable effect ${key}`);
  }
  const {config,registry}=canonicalizeTimelinePair(workspace.seed.config,workspace.seed.registry??{assets:{}});
  const output=projectOutputTimelineConfig({...config,tracks:config.tracks??[],registry:{}}).config;
  const fps=config.output.fps;
  if(options.modern){
   const unsafeExtensions=options.hasEffectsExtensions||(options.nativeExtensions??[]).some((id:string)=>id!=='haus.astrid.transcript-lane');
   for(const clip of output.clips){
    const track=(config.tracks??[]).find((t:any)=>t.id===clip.track),asset=clip.asset?registry.assets[clip.asset]:undefined;
    const media=clip.elementRef?.kind==='animation'||((!clip.elementRef||clip.elementRef.kind==='transition')&&(!clip.clipType||['media','hold','image'].includes(clip.clipType)));
    if(!media||track?.kind==='audio'||clip.clipType==='automation'||clip.enabled===false||clip.active===false||clip.disabled||clip.hidden||clip.deleted||clip.opacity===0||track?.opacity===0||!asset?.type||!(/^(video|image)/.test(asset.type)))continue;
    const transition=transitionReferenceId(clip.transition);if(clip.transition&&!['cross-fade','crossfade','fade'].includes(transition??''))throw Error(`Clip ${clip.id}: transition ${transition} has unsupported media visibility`);
    const entrance=(clip.entrance as any)?.id??clip.entrance?.type,exit=(clip.exit as any)?.id??clip.exit?.type;
    if(unsafeExtensions&&(entrance||exit||clip.continuous))throw Error(`Clip ${clip.id}: extension-provided media visibility cannot be verified`);
    if(entrance&&entrance!=='fade')throw Error(`Clip ${clip.id}: entrance ${entrance} has unsupported media visibility`);
    if(exit&&exit!=='fade-out')throw Error(`Clip ${clip.id}: exit ${exit} has unsupported media visibility`);
    if(clip.continuous&&!Object.prototype.hasOwnProperty.call(continuousEffects,clip.continuous.type))throw Error(`Clip ${clip.id}: continuous media visibility cannot be verified`);
   }
   for(const [index,revision] of (options.timeline?.revisions??[]).entries())for(const edit of revision.clips??[]){const clip=config.clips.find((c:any)=>c.id===edit.id);if(clip?.app?.canonicalTiming&&((edit.at!==undefined&&edit.at!==clip.at)||(edit.duration!==undefined&&Math.abs(edit.duration-getClipTimelineDuration(clip))>1e-7)))throw Error(`Timeline revision ${index+1} clip ${clip.id}: revised canonical timing cannot be verified`);}
  }
  for(const clip of output.clips){
   if(clip.elementRef){const r=clip.elementRef;const known=PUBLIC_ASTRID_ELEMENT_HOST.descriptors.some(e=>e.id===r.id&&e.kind===r.kind&&e.packId===r.packId&&e.revision===r.revision);if(!known||!PUBLIC_ASTRID_ELEMENT_HOST.resolveComponent(r.id,r.kind,r.packId,r.revision))throw Error(`Clip ${clip.id} has unavailable element ${r.id}`);}
   else if(clip.clipType&&clip.clipType!=='image'&&!(BUILTIN_CLIP_TYPES as readonly string[]).includes(clip.clipType)&&!PUBLIC_ASTRID_ELEMENT_HOST.resolveComponent(clip.clipType,'effect')&&!Object.prototype.hasOwnProperty.call(PUBLIC_ASTRID_ELEMENT_HOST.sequenceRegistry,clip.clipType))throw Error(`Clip ${clip.id} has unavailable kind ${clip.clipType}`);
   const builtins={...entranceEffects,...exitEffects,...continuousEffects};
   for(const phase of ['entrance','exit'] as const){const effect=clip[phase];if(!effect)continue;try{resolvePreviewAnimationReference(effect,phase,fps);}catch(error){const id=(effect as {id?:string;type?:string}).id??effect.type;if(!Object.prototype.hasOwnProperty.call(builtins,id)||String(error).includes('phase '))throw Error(`Clip ${clip.id} has unavailable ${phase} ${id}`);}}
   if(clip.continuous&&!Object.prototype.hasOwnProperty.call(builtins,clip.continuous.type))throw Error(`Clip ${clip.id} has unavailable continuous effect ${clip.continuous.type}`);
   if(clip.effects){for(const entry of (Array.isArray(clip.effects)?clip.effects:[clip.effects]))for(const key of Object.keys(entry))if(!['fade_in','fade_out'].includes(key))throw Error(`Clip ${clip.id} has unavailable effect ${key}`);}
  }
  return {tracks:config.tracks,clips:config.clips.map((c:any)=>({id:c.id,track:c.track,start:c.at??0,duration:getClipTimelineDuration(c),asset:c.asset??null})),durationFrames:Math.max(1,...output.clips.map((c:any)=>secondsToFrames(c.at,fps)+getClipDurationInFrames(c,fps)))};
 },
 example(){const e=LIGHT_STUDY_PUBLIC_EXAMPLE;return {id:e.timelineId,projectName:e.metadata.title,timelineId:e.timelineId,timelineName:e.metadata.title,seed:{config:e.timeline,registry:e.assetRegistry}};},
 async archive(){const input=document.querySelector<HTMLInputElement>('#archive')!;if(!input.files?.[0])throw Error('No archive selected');archive=await readTimelineArchive(input.files[0]);return {timeline:archive.timeline,manifest:archive.manifest,transcripts:archive.transcripts,media:archive.media};},
 async chunk(digest:string,offset:number,size:number){const entry=archive.entries.find(item=>item.name===`media/${digest}`);if(!entry)throw Error(`Missing media ${digest}`);const bytes=new Uint8Array(await entry.blob.slice(offset,offset+size).arrayBuffer());let out='';for(const byte of bytes)out+=String.fromCharCode(byte);return btoa(out);},
}});
