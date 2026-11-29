/** Build a silent stepped workspace from owned staged media, preserving originals. */
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdtemp,copyFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join,resolve,relative,isAbsolute,extname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mediaStreams,verifySilent} from './silent-media.mjs';
const [app,directory,id]=process.argv.slice(2);
const {default:spec}=await import(pathToFileURL(join(directory,'definition.ts')));
const {config,registry}=spec.workspace.seed,assets=registry?.assets??{};
const digest=async path=>{const hash=createHash('sha256');for await(const chunk of createReadStream(path))hash.update(chunk);return hash.digest('hex');};
const probe=mediaStreams;
const pathFor=file=>{if(typeof file!=='string'||!file)throw Error('Capture media has no local file');const base=file.startsWith('/')?join(app,'public'):directory;const name=file.startsWith('/')?file.slice(1):file.replace(new RegExp(`^\\./demos/${id}/`),'');const path=resolve(base,name),rel=relative(base,path);if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('Capture media escapes its workspace');return path;};
const audioTracks=new Set((config.tracks??[]).filter(track=>track.kind==='audio').map(track=>track.id));
const sourceTracks=new Set((config.tracks??[]).filter(track=>track.role==='source').map(track=>track.id));
const infos=new Map();
async function assetInfo(assetId){if(infos.has(assetId))return infos.get(assetId);const asset=assets[assetId];if(!asset?.file)throw Error(`Capture asset ${assetId} has no local file`);const source=pathFor(asset.file),info={source,sha256:await digest(source),streams:probe(source)};infos.set(assetId,info);return info;}
const removed=new Set();for(const clip of config.clips){if(audioTracks.has(clip.track)||String(assets[clip.asset]?.type??'').startsWith('audio')){removed.add(clip.id);continue;}if(!sourceTracks.has(clip.track)&&String(assets[clip.asset]?.type??'').startsWith('video')){const info=await assetInfo(clip.asset);if(!info.streams.some(stream=>stream.codec_type==='video'))removed.add(clip.id);}}
for(const [index,revision] of (spec.timeline?.revisions??[]).entries())for(const change of revision.clips??[]){const clip=config.clips.find(item=>item.id===change.id);if(clip&&removed.has(clip.id)&&!audioTracks.has(clip.track)&&!sourceTracks.has(clip.track)&&change.asset&&!String(assets[change.asset]?.type??'').startsWith('audio'))throw Error(`Timeline revision ${index+1} clip ${clip.id}: an omitted audio-only clip cannot become visual in a silent capture`);}
const omittedClips=config.clips.filter(clip=>removed.has(clip.id)).map(clip=>({id:clip.id,track:clip.track,asset:clip.asset??null}));
const omittedTracks=(config.tracks??[]).filter(track=>audioTracks.has(track.id)).map(track=>track.id);
const omittedCues=[];
if(spec.timeline?.revisions){spec.timeline.revisions=spec.timeline.revisions.flatMap((revision,index)=>{const omitted=revision.clips.filter(change=>removed.has(change.id));if(omitted.length)omittedCues.push({revision:index+1,clipIds:omitted.map(c=>c.id)});const clips=revision.clips.filter(change=>!removed.has(change.id));return clips.length?[{...revision,clips}]:[];});}
if(spec.timeline?.buildUp)for(const key of ['initial','order'])if(spec.timeline.buildUp[key]){const clipIds=spec.timeline.buildUp[key].filter(item=>removed.has(item));if(clipIds.length)omittedCues.push({buildUp:key,clipIds});spec.timeline.buildUp[key]=spec.timeline.buildUp[key].filter(item=>!removed.has(item));}
config.clips=config.clips.filter(clip=>!removed.has(clip.id));config.tracks=(config.tracks??[]).filter(track=>!audioTracks.has(track.id));
const used=new Set(config.clips.filter(clip=>!sourceTracks.has(clip.track)&&clip.asset).map(clip=>clip.asset));
for(const [index,revision] of (spec.timeline?.revisions??[]).entries())for(const change of revision.clips??[]){const clip=config.clips.find(item=>item.id===change.id);if(clip&&!sourceTracks.has(clip.track)&&change.asset){if(String(assets[change.asset]?.type??'').startsWith('audio'))throw Error(`Timeline revision ${index+1} clip ${change.id}: audio-only replacement cannot be shown in a silent capture`);used.add(change.asset);}}
const omittedAssets=[];for(const assetId of new Set(omittedClips.map(clip=>clip.asset).filter(Boolean))){const asset=assets[assetId],sourceOnly=omittedClips.filter(clip=>clip.asset===assetId).every(clip=>sourceTracks.has(clip.track));try{if(!asset?.file)throw Error('no local locator');const info=await assetInfo(assetId);omittedAssets.push({id:assetId,originalFile:asset.file,originalSha256:info.sha256,originalStreams:info.streams});}catch(error){if(!sourceOnly)throw Error(`Omitted audio asset ${assetId} cannot be verified: ${error.message}`);omittedAssets.push({id:assetId,originalFile:asset?.file??null,declaredDigest:asset?.content_sha256??asset?.media_id??null,unavailable:true});}}
const output=await mkdtemp(join(directory,'.astrid-silent-'));const outputName=basename(output),prepared=[],copies=new Map();
for(const assetId of used){const asset=assets[assetId];if(!asset?.file||!String(asset.type??'').startsWith('video'))continue;const info=await assetInfo(assetId),source=info.source,originalSha256=info.sha256,before=info.streams,videos=before.filter(s=>s.codec_type==='video'),audio=before.filter(s=>s.codec_type==='audio');if(!videos.length)throw Error(`Capture asset ${assetId} has no video stream`);
 const extension=extname(source).toLowerCase()||({ 'video/mp4':'.mp4','video/webm':'.webm' }[asset.type]);if(!extension||!/^\.[a-z0-9]{1,8}$/.test(extension))throw Error(`Capture asset ${assetId} has unsupported container`);
 const target=join(output,`${originalSha256}${extension}`);if(!copies.has(target)){if(audio.length)execFileSync('ffmpeg',['-v','error','-n','-i',source,'-map','0','-map','-0:a','-c','copy',target]);else await copyFile(source,target,1);copies.set(target,true);}
 let after;try{after=verifySilent(target,videos.length);}catch(error){throw Error(`Capture asset ${assetId}: ${error.message}`);}
 const afterVideos=after.filter(s=>s.codec_type==='video');for(let i=0;i<videos.length;i++)for(const key of ['codec_name','time_base','start_time','duration','nb_frames'])if((videos[i][key]??null)!==(afterVideos[i][key]??null))throw Error(`Capture asset ${assetId}: video ${key} changed during silent preparation`);
 const captureSha256=await digest(target),captureFile=`./demos/${id}/${outputName}/${originalSha256}${extension}`;prepared.push({id:assetId,originalFile:asset.file,originalMediaId:asset.media_id??null,originalSha256,captureFile,captureSha256,audioStreamsRemoved:audio.length,originalStreams:before,captureStreams:after});asset.file=captureFile;asset.content_sha256=captureSha256;delete asset.media_id;
}
const info={reason:'Screen capture is silent; audio is added during editing.',omittedTracks,omittedClips,omittedCues,omittedAssets,assets:prepared};
await writeFile(join(directory,'capture-audio.json'),JSON.stringify(info,null,2));await writeFile(join(directory,'definition.ts'),`export default ${JSON.stringify(spec)};\n`);
