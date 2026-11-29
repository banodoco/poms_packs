import {useSyncExternalStore} from 'react';
import {ConversationPresentation, type ConversationItem} from '@/shared/components/conversation/index.ts';
import {getClipDurationInFrames, getClipTimelineDuration, secondsToFrames} from '@/tools/video-editor/lib/config-utils.ts';
import {canonicalizeTimelinePair} from '@/tools/video-editor/lib/timeline-domain.ts';
import {boundCanonicalConfigClips} from '@/tools/video-editor/lib/canonicalRenderBounds.ts';
import {isGeneratedRemotionModuleClip} from '@/tools/video-editor/lib/generated-lanes.ts';
import {continuousEffects} from '@/tools/video-editor/effects/index.tsx';
import {clipSequenceTiming} from '@/tools/video-editor/compositions/ClipTransition.tsx';
import {transitionReferenceFrames,transitionReferenceId} from '@/tools/video-editor/lib/transition-reference.ts';
import {resolveTransition} from '@/tools/video-editor/transitions/catalog.ts';
import {clipOpacity} from '@banodoco/timeline-composition/evaluation';
import type {ResolvedTimelineClip} from '@/tools/video-editor/types/index.ts';
import {setPreviewPlaybackPreferences} from '@/tools/video-editor/components/PreviewPanel/previewPlaybackPreferences.ts';
import {mountAstridDemo, contract, type DemoFocus, type DemoController} from '@/app/demo/index.tsx';
import {ASTRID_EDITOR_EXTENSIONS} from '@astrid/packs/rendering/editor/catalog';
import type {DataKindSourceItem} from '@astrid/editor-sdk';
import type {DemoBrowserEffects, DemoDefinition, DemoView} from './demo-types.ts';

const definitions = import.meta.glob<{default: DemoDefinition}>('./demos/*/definition.ts', {eager: true});
const effectsModules = import.meta.glob<DemoBrowserEffects>('./demos/*/effects.tsx', {eager: true});
const options = new URLSearchParams(window.location.search);
const requestedDemo = options.get('demo');
const stepped = options.get('stepped') === '1';
const stagedDefinitions = Object.keys(definitions);
const definitionPath = requestedDemo === null && stagedDefinitions.length === 1
  ? stagedDefinitions[0]
  : `./demos/${requestedDemo}/definition.ts`;
const demo = definitions[definitionPath]?.default;
if (!demo || (requestedDemo !== null && demo.id !== requestedDemo)) {
  throw Error(`Demo not available: ${requestedDemo ?? 'no staged selection'}`);
}
const effects = effectsModules[definitionPath.replace(/definition\.ts$/, 'effects.tsx')];
const {workspace, panels} = demo;
const modern = 'poses' in demo;
const legacySource = 'source' in demo ? demo.source : null;
const sourceFps = legacySource?.fps ?? workspace.seed.config.output?.fps;
if (!sourceFps) throw Error('Missing timeline frame rate');
const sourceFile = legacySource ? workspace.seed.registry?.assets[legacySource.id]?.file : undefined;
if (legacySource && !sourceFile) throw Error(`Missing source file for asset ${legacySource.id}`);
const source = sourceFile ? new URL(sourceFile, document.baseURI).href : '';
const startupConfig=modern?canonicalizeTimelinePair(workspace.seed.config,workspace.seed.registry??{assets:{}}).config:workspace.seed.config;
let conversation: readonly ConversationItem[] = [];
let draft='';
let chatSnapshot={conversation,draft};
const subscribers = new Set<() => void>();
function ScriptedConversation() {
 const snapshot=useSyncExternalStore(callback=>{subscribers.add(callback);return()=>subscribers.delete(callback);},()=>chatSnapshot);
 return <ConversationPresentation items={snapshot.conversation} label="Astrid" avatarSrc="/astrid-mink-provisional.webp" footer={<textarea aria-label="Message" readOnly value={snapshot.draft} className="block min-h-10 w-full resize-none rounded-xl border border-border/70 bg-card px-3 py-2 text-sm leading-5 text-card-foreground" />} />;
}


const nativeIds = demo.nativeExtensions ?? [];
const nativeExtensions = ASTRID_EDITOR_EXTENSIONS.filter(extension => nativeIds.includes(String(extension.manifest.id)));
if (nativeExtensions.length !== nativeIds.length) throw Error(`Missing native extensions for demo ${demo.id}`);
const root = document.getElementById('root');
if (!root) throw Error('Missing Astrid demo root');
document.title = demo.title;
const interactive = options.get('controls') === 'on';
const host = mountAstridDemo(root, {
  workspace,
  extensions: [...nativeExtensions, ...(effects?.extensions ?? [])],
  dark: options.get('theme') !== 'light',
  captureObservation: stepped && modern,
  patchAudit: stepped && modern,
  chat: options.get('chat') === 'off' ? false : 'chat' in demo && demo.chat ? <ScriptedConversation /> : undefined,
  chatToggle: interactive,
  themeToggle: interactive,
});

const preview = '[data-testid="video-editor-preview-surface"]';
const selectors = new Map([
  ['player.media', `${preview} .__remotion-player`],
  ['panel', '[data-testid="video-editor-right-panel-dock"][data-open="true"]'],
  ['preview', preview],
]);
const lanes = demo.lanes ?? {};
for (const [key, lane] of Object.entries(lanes)) {
  selectors.set(`lane.${key}`, `[data-lane-kind="${CSS.escape(lane.kindId)}"]`);
}

function anchorSelector(key: string) {
  const selector = selectors.get(key);
  if (!selector) throw Error(`Unknown demo anchor: ${key}`);
  return selector;
}

function controller() {
  if (!host.controller) throw Error('Demo controller unavailable');
  return host.controller;
}

function box(element: Element) {
  const rect = element.getBoundingClientRect();
  let x = Math.max(0, rect.left);
  let y = Math.max(0, rect.top);
  let right = Math.min(innerWidth, rect.right);
  let bottom = Math.min(innerHeight, rect.bottom);
  const scroller = element.closest('.timeline-canvas-edit-area');
  if (scroller) {
    const bounds = scroller.getBoundingClientRect();
    x = Math.max(x, bounds.left);
    y = Math.max(y, bounds.top);
    right = Math.min(right, bounds.right);
    bottom = Math.min(bottom, bounds.bottom);
  }
  return {x, y, width: right - x, height: bottom - y};
}

const identities = new WeakMap<Element, string>();
let nextIdentity = 1;
function identity(element: Element) {
  let key = identities.get(element);
  if (!key) {
    key = String(nextIdentity++);
    identities.set(element, key);
  }
  return key;
}

type ObservedClip={id:string;track:string;at:number;duration:number;asset?:string};
let desiredClips:readonly ObservedClip[]=startupConfig.clips.map(clip=>({id:clip.id,track:clip.track,at:clip.at,duration:getClipTimelineDuration(clip),...(clip.asset?{asset:clip.asset}:{})}));
const rendersMedia=(clip:{clipType?:string;elementRef?:{kind?:string}})=>clip.elementRef?.kind==='animation'||((!clip.elementRef||clip.elementRef.kind==='transition')&&(!clip.clipType||['media','hold','image'].includes(clip.clipType)));
type MediaOccurrence={id:string;start:number;end:number;src:string;visible:(frame:number)=>boolean};
let imageClips:MediaOccurrence[]=[];
const visibleElement=(element:HTMLElement)=>{
 for(let node:HTMLElement|null=element;node;node=node.parentElement){const style=getComputedStyle(node);if(node.hidden||style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0)return false;}
 const rect=element.getBoundingClientRect();return rect.width>0&&rect.height>0;
};
const equalClips=(actual:readonly ObservedClip[],expected:readonly ObservedClip[])=>{
 if(actual.length!==expected.length)return false;
 const round=(n:number)=>Math.round(n*10000)/10000;
 return expected.every(item=>actual.some(other=>other.id===item.id&&other.track===item.track&&round(other.at)===round(item.at)&&round(other.duration)===round(item.duration)&&other.asset===item.asset));
};

// Markers have no clip id, so require a one-for-one URL multiset for all
// active video clip IDs. This also catches one missing marker among valid ones.
let videoClips:MediaOccurrence[]=[];
function setModernMedia(authored:readonly ResolvedTimelineClip[]){
 const clips=boundCanonicalConfigClips(authored);
 const videos:MediaOccurrence[]=[],images:MediaOccurrence[]=[];
 const sorted=new Map<string,ResolvedTimelineClip[]>();
 for(const clip of clips){if(clip.clipType==='automation'||(clip.clipType==='effect-layer'&&!clip.elementRef&&!isGeneratedRemotionModuleClip(clip)))continue;const items=sorted.get(clip.track)??[];items.push(clip);sorted.set(clip.track,items);}
 for(const items of sorted.values())items.sort((a,b)=>a.at-b.at);
 for(const clip of clips){
  const track=workspace.seed.config.tracks?.find(item=>item.id===clip.track),asset=clip.asset?workspace.seed.registry?.assets[clip.asset]:undefined;
  if(clip.clipType==='automation'||!rendersMedia(clip)||track?.role==='source'||track?.kind==='audio'||clip.enabled===false||clip.active===false||clip.disabled||clip.hidden||clip.deleted||clip.opacity===0||track?.opacity===0||!asset?.type||!(/^(video|image)/.test(asset.type)))continue;
  if(!asset.file)throw Error(`Media clip ${clip.id} has no file`);
  const siblings=sorted.get(clip.track)!,index=siblings.indexOf(clip),predecessor=index>0?siblings[index-1]:null;
  const {from,effectiveDuration}=clipSequenceTiming(clip,sourceFps,predecessor);
  const transition=clip.transition,transitionId=transitionReferenceId(transition);
  if(transition&&transitionId!=='cross-fade'&&transitionId!=='crossfade'&&transitionId!=='fade')throw Error(`Clip ${clip.id}: transition ${transitionId} has unsupported media visibility`);
  if((demo.nativeExtensions?.some(id=>id!=='haus.astrid.transcript-lane')||effects?.extensions?.length)&&(clip.entrance||clip.exit||clip.continuous))throw Error(`Clip ${clip.id}: extension-provided media visibility cannot be verified`);
  const entrance=(clip.entrance as {id?:string;type?:string}|undefined)?.id??clip.entrance?.type,exit=(clip.exit as {id?:string;type?:string}|undefined)?.id??clip.exit?.type;
  if(entrance&&entrance!=='fade')throw Error(`Clip ${clip.id}: entrance ${entrance} has unsupported media visibility`);
  if(exit&&exit!=='fade-out')throw Error(`Clip ${clip.id}: exit ${exit} has unsupported media visibility`);
  if(clip.continuous&&!Object.prototype.hasOwnProperty.call(continuousEffects,clip.continuous.type))throw Error(`Clip ${clip.id}: continuous media visibility cannot be verified`);
  const transitionFrames=transitionReferenceFrames(transition,sourceFps),record=transitionId?resolveTransition(transitionId):undefined;
  const occurrence:MediaOccurrence={id:clip.id,start:from,end:from+effectiveDuration,src:new URL(asset.file,document.baseURI).href,visible(frame){
   const local=frame-from;
   if(transition&&record){const progress=Math.max(0,Math.min(1,local/Math.max(1,transitionFrames)));const style=typeof record.renderer==='function'?(record.renderer as (p:number,params:Record<string,unknown>)=>{opacity?:number})(progress,transition.params??{}):record.renderer as {opacity?:number};if(style.opacity!==undefined&&!Number.isFinite(style.opacity))throw Error(`Clip ${clip.id}: transition opacity cannot be verified`);if(style.opacity===0)return false;}
   if(entrance==='fade'&&local===0)return false;
   if(exit==='fade-out'&&local>=getClipDurationInFrames(clip,sourceFps))return false;
   const opacity=clipOpacity({...clip,opacity:undefined} as never,local,sourceFps);if(!Number.isFinite(opacity))throw Error(`Clip ${clip.id}: fade opacity cannot be verified`);return opacity!==0;
  }};
  (asset.type.startsWith('video')?videos:images).push(occurrence);
 }
 videoClips=videos;imageClips=images;
}
if(stepped&&modern)setModernMedia(startupConfig.clips);
else if(stepped)videoClips=startupConfig.clips.flatMap(clip=>{
 const track=workspace.seed.config.tracks?.find(item=>item.id===clip.track),asset=clip.asset?workspace.seed.registry?.assets[clip.asset]:undefined;
 if(track?.role==='source'||!clip.asset||clip.enabled===false||clip.active===false||clip.disabled||clip.hidden||clip.deleted||clip.opacity===0||track?.opacity===0||!asset?.type?.startsWith('video'))return [];
 if(!asset.file)throw Error(`Video clip ${clip.id} has no file`);const start=Math.max(0,secondsToFrames(clip.at,sourceFps));return [{id:clip.id,start,end:start+getClipDurationInFrames(clip,sourceFps),src:new URL(asset.file,document.baseURI).href,visible:()=>true}];
});
function checkPresented(expected: readonly {id:string;src:string}[], actual: readonly {src:string;frame:string|null;decoded:boolean}[], frame:number, failures:readonly string[]) {
  if ((!modern && !expected.length) || failures.some(id => expected.some(clip => clip.id === id))) return false;
  const remaining = [...actual];
  for (const clip of expected) {
    const index = remaining.findIndex(marker => marker.src === clip.src && marker.decoded && marker.frame === String(frame));
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  return remaining.length === 0;
}
function readiness(frame: number, ignoreCover=false) {
  if (!stepped) {
    const marker = Array.from(document.querySelectorAll<HTMLElement>(`${preview} [data-preview-decoded-frame="true"]`)).find(item => item.dataset.previewPresentedFrame === String(frame) && item.dataset.previewMediaSrc && new URL(item.dataset.previewMediaSrc, document.baseURI).href === source);
    return {ready:Boolean(marker),marker,observed:null,media:undefined};
  }
  const expected = videoClips.filter(clip => clip.start <= frame && frame < clip.end && clip.visible(frame));
  const observed=modern?controller().observePreview?.():null;
  const markers = Array.from(document.querySelectorAll<HTMLElement>(`${preview} [data-preview-decoded-frame]`))
    .filter(marker => {
      const parent = marker.parentElement;
      if (!parent) return false;
      const bounds = parent.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0 || getComputedStyle(parent).visibility !== 'visible') return false;
      // The marker itself is hidden metadata. Its containing video and every
      // ancestor, including the track layer, determine effective visibility.
      for (let node: HTMLElement | null = parent; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (Number(style.opacity) === 0 || style.display === 'none') return false;
      }
      return true;
    });
  const actual = markers.map(marker => ({src:new URL(marker.dataset.previewMediaSrc ?? '', document.baseURI).href,frame:marker.dataset.previewPresentedFrame ?? null,decoded:marker.dataset.previewDecodedFrame === 'true'}));
  const failures = Array.from(document.querySelectorAll<HTMLElement>(`${preview} [data-clip-id][data-media-state="error"]`)).map(node=>node.dataset.clipId ?? '');
  const expectedImages=imageClips.filter(clip=>clip.start<=frame&&frame<clip.end&&clip.visible(frame));
  const images=Array.from(document.querySelectorAll<HTMLImageElement>(`${preview} img[data-media-state]`)).filter(visibleElement);
  const remaining=[...images];
  const imagesReady=expectedImages.every(clip=>{const index=remaining.findIndex(image=>image.dataset.mediaState==='ready'&&image.complete&&image.naturalWidth>0&&new URL(image.currentSrc||image.src,document.baseURI).href===clip.src);if(index<0)return false;remaining.splice(index,1);return true;})&&remaining.length===0&&!failures.some(id=>expectedImages.some(clip=>clip.id===id));
  const visibleFallback=modern&&Array.from(document.querySelectorAll<HTMLElement>(`${preview} [data-media-state="error"], ${preview} [data-media-state="pending"], ${preview} [data-astrid-preview-failed-poster="true"]`)).some(visibleElement);
  const cover=document.querySelector<HTMLElement>(`${preview} [data-testid="preview-first-frame-cover"]`);
  const coverReady=!cover||Number(getComputedStyle(cover).opacity)===0;
  const observedReady=!modern||Boolean(observed&&observed.frame===frame&&observed.generation===observed.deliveredGeneration&&equalClips(observed.clips,desiredClips)&&imagesReady&&(ignoreCover||coverReady)&&!visibleFallback);
  return {ready:observedReady&&checkPresented(expected,actual,frame,failures),marker:markers.find(marker=>new URL(marker.dataset.previewMediaSrc ?? '',document.baseURI).href === source),observed,media:{videos:actual.map(item=>item.src),images:images.map(image=>new URL(image.currentSrc||image.src,document.baseURI).href)}};
}
function decoded(frame: number) { return readiness(frame).marker; }

const appDemo = {
  demoId: demo.id,
  contract,
  captureSupported: () => !modern || (typeof host.controller?.observePreview === 'function' && typeof host.controller?.flushPreview === 'function' && typeof host.controller?.readPatchAudit === 'function'),
  source,
  anchorSelector,
  ready: () => host.controller?.ready() === true,
  view(view: DemoView) {
    const panel = panels[view.panel];
    if (!panel) throw Error(`Unknown panel destination: ${view.panel}`);
    let transcript = false;
    const transientLanes: Record<string, readonly DataKindSourceItem[]> = {};
    for (const key of view.lanes) {
      const lane = lanes[key];
      if (!lane) throw Error(`Unknown demo lane: ${key}`);
      if (lane.transcript) transcript = true;
      else if (lane.schemaRef && lane.items) transientLanes[lane.schemaRef] = lane.items;
      else throw Error(`Missing transient fixture for lane: ${key}`);
    }
    controller().setView({panel, layout: view.layout, transcript, lanes: transientLanes});
  },
  panelReady(key: string) {
    const target=panels[key];
    if(!target)throw Error(`Unknown panel destination: ${key}`);
    const dock=document.querySelector<HTMLElement>('[data-testid="video-editor-right-panel-dock"][data-open="true"]');
    if(!dock)return false;
    const tab=target==='host:properties'?'Inspector':target==='host:extensions'?'Extensions':null;
    if(tab)return Array.from(dock.querySelectorAll<HTMLElement>('[role="tab"][aria-selected="true"]')).some(element=>element.getAttribute('aria-label')?.startsWith(tab));
    const element=dock.querySelector<HTMLElement>(`[data-panel-key="${CSS.escape(target)}"]`);
    if(!element)return false;
    for(let node:HTMLElement|null=element;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(node.hidden||style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0)return false;
    }
    const bounds=element.getBoundingClientRect();return bounds.width>0&&bounds.height>0;
  },
  laneReady(key:string) {
    if(!lanes[key])throw Error(`Unknown demo lane: ${key}`);
    const selector=anchorSelector(`lane.${key}`);
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).some(element=>{
      const bounds=box(element);return bounds.width>0&&bounds.height>0&&visibleElement(element);
    });
  },
  seek: (seconds: number) => controller().seek(seconds),
  playbackRate: (rate: number) => setPreviewPlaybackPreferences({rate}),
  applyFrame(frame: {conversation:ConversationItem[];draft:string;patch:{id:string;patch:Parameters<DemoController['applyPatch']>[1]}|null;timeline:{clips:{id:string;at:number;duration:number;asset?:string}[]}|null}) {
    if(frame.patch)controller().applyPatch(frame.patch.id,frame.patch.patch);
    conversation=frame.conversation;draft=frame.draft;chatSnapshot={conversation,draft};for(const notify of subscribers)notify();
    if(frame.timeline){
      desiredClips=frame.timeline.clips.map(clip=>{const original=workspace.seed.config.clips.find(item=>item.id===clip.id);if(!original)throw Error(`Unknown clip ${clip.id}`);return {...clip,track:original.track,...(clip.asset===undefined&&original.asset?{asset:original.asset}:{})};});
      const updated=desiredClips.map(clip=>{const original=startupConfig.clips.find(item=>item.id===clip.id)!;const changed=clip.at!==original.at||Math.abs(clip.duration-getClipTimelineDuration(original))>1e-7;
        if(!changed)return {...original,asset:clip.asset};
        if(original.app?.canonicalTiming)throw Error(`Clip ${clip.id}: revised canonical timing cannot be verified`);
        return {...original,at:clip.at,asset:clip.asset,hold:clip.duration,speed:1,from:undefined,to:undefined};
      });
      setModernMedia(updated);
    }
  },
  patchAudit: () => {const read=controller().readPatchAudit;if(!read)throw Error('Demo patch audit unavailable');return read();},
  flushPreview: () => controller().flushPreview?.() ?? false,
  previewObservation: () => controller().observePreview?.() ?? null,
  pause: () => controller().pause(),
  play() {
    if(modern){controller().play();return;}
    const button = document.querySelector<HTMLButtonElement>('button[aria-label="Play"]');
    if (!button) throw Error('Native playback control unavailable');
    button.click();
  },
  currentTime: () => controller().currentTime(),
  frameReady: (frame: number) => readiness(frame).ready,
  readinessDetails: (frame:number) => {
    const result=readiness(frame),select=(items:MediaOccurrence[])=>items.filter(item=>item.start<=frame&&frame<item.end&&item.visible(frame)).map(({id,start,end,src})=>({id,start,end,src}));
    const nodes=Array.from(document.querySelectorAll<HTMLElement>(`${preview} [data-preview-decoded-frame], ${preview} img[data-media-state], ${preview} [data-media-state="error"]`)).map(node=>({tag:node.tagName,src:(()=>{const value=node.dataset.previewMediaSrc??(node instanceof HTMLImageElement?node.currentSrc||node.src:undefined);return value?new URL(value,document.baseURI).href:undefined;})(),presented:node.dataset.previewPresentedFrame,decoded:node.dataset.previewDecodedFrame,state:node.dataset.mediaState,clipId:node.dataset.clipId,visible:visibleElement(node.parentElement??node),ancestors:(()=>{const values=[];for(let p:HTMLElement|null=node.parentElement;p;p=p.parentElement){const style=getComputedStyle(p);values.push({tag:p.tagName,opacity:style.opacity,display:style.display,visibility:style.visibility});}return values;})()}));
    const cover=document.querySelector<HTMLElement>(`${preview} [data-testid="preview-first-frame-cover"]`);
    const covers=Array.from(document.querySelectorAll<HTMLElement>('[data-testid="preview-first-frame-cover"]')).map(element=>({classes:[...element.classList],opacity:getComputedStyle(element).opacity,host:element.parentElement?.getAttribute('data-testid')??null}));
    return {frame,ready:result.ready,nonCoverReady:readiness(frame,true).ready,observed:result.observed,expectedVideos:select(videoClips),expectedImages:select(imageClips),activeVideos:videoClips.filter(item=>item.start<=frame&&frame<item.end).map(({id,start,end,src})=>({id,start,end,src})),allVideoSources:videoClips.map(item=>item.src),nodes,coverOpacity:cover?getComputedStyle(cover).opacity:null,covers};
  },
  preloadFrames: () => [...new Set(videoClips.map(clip => clip.start))].sort((a,b)=>a-b),
  checkPresented,
  focus: (value: DemoFocus) => controller().focus(value),
  paint(mode: string, actions: Record<string, number>, frame: number) {
    if (effects?.paint) effects.paint(mode, actions, frame, decoded(frame));
    else if (mode !== 'standard') throw Error(`Missing browser effect for preview: ${mode}`);
  },
  clear: () => effects?.clear?.(),
  observe(focus: string, frame: number) {
    const editor = document.querySelector('[data-video-editor-instance]');
    const player = document.querySelector(anchorSelector('player.media'));
    if (!editor || !player) throw Error('Missing native shell/player');
    const anchors: Record<string, ReturnType<typeof box>> = {};
    const required=new Set(['player.media',...(focus==='none'?[]:[focus])]);
    const keys=[...new Set([...selectors.keys(),...required])];
    for (const key of keys) {
      const element = Array.from(document.querySelectorAll(anchorSelector(key))).find(candidate => {
        const bounds = box(candidate);
        return bounds.width > 0 && bounds.height > 0 && visibleElement(candidate as HTMLElement);
      });
      if (!element) {if(required.has(key))throw Error(`Missing visible native anchor: ${key}`);continue;}
      anchors[key] = box(element);
    }
    for (const element of document.querySelectorAll<HTMLElement>('.clip-action[data-clip-id]')) {
      const id=element.dataset.clipId, bounds=box(element);
      if(id && bounds.width>0 && bounds.height>0 && visibleElement(element)) anchors[`clip.${id}`]=bounds;
    }
    const result=readiness(frame),ready=result.ready;
    return {workspace: identity(editor), player: identity(player), ready, sourceFrame: modern ? result.observed?.frame ?? -1 : ready ? frame : -1, ...(modern?{media:result.media,delivery:result.observed?{generation:result.observed.generation,deliveredGeneration:result.observed.deliveredGeneration}:null}:{}), anchors};
  },
  dispose() {
    effects?.clear?.();
    host.dispose();
  },
};
Object.assign(window, {__astridImportableDemo: appDemo});
