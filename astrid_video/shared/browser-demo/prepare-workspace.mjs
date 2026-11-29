import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {mkdir,open,stat,writeFile} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
const [app,url,directory,id,archiveArg,startArg,secondsArg]=process.argv.slice(2);
let spec=archiveArg?null:(await import(pathToFileURL(join(directory,'definition.ts')))).default;
if(spec?.workspace && ('archive' in spec.workspace||'example' in spec.workspace)){
 const keys=Object.keys(spec.workspace);if(keys.length!==1||!['archive','example'].includes(keys[0])||typeof spec.workspace[keys[0]]!=='string'||!spec.workspace[keys[0]]||(keys[0]==='archive'&&!/.+\.astrid$/.test(spec.workspace.archive)))throw Error('Workspace reference must contain exactly one valid archive or example');
}
const archivePath=archiveArg|| (spec?.workspace?.archive ? resolve(directory,spec.workspace.archive) : '');
if(!archiveArg&&archivePath){const rel=relative(directory,archivePath);if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('Workspace archive escapes its fixture');}
const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true,args:['--disable-dev-shm-usage']});
try {
 const page=await browser.newPage();await page.goto(url);await page.waitForFunction(()=>window.astridWorkspaceLoader);
 if(archivePath){
  await page.locator('#archive').setInputFiles(resolve(archivePath));
  const data=await page.evaluate(()=>window.astridWorkspaceLoader.archive());
  const {timeline,manifest,media,transcripts}=data,parent=timeline.parent,config=parent.config,registry=parent.registry;
  if(timeline.schema_version!==1||!config||!registry?.assets)throw Error('Archive has no supported parent timeline');
  if(['shots','placements'].some(key=>timeline[key]!=null&&(typeof timeline[key]!=='object'||Object.keys(timeline[key]).length)))throw Error('Archive shots and placements are not supported by this demo host');
  await page.evaluate(({elements,bundle})=>window.astridWorkspaceLoader.validateManifest(elements,bundle),{elements:manifest.elements,bundle:timeline});
  if(parent.clips&&JSON.stringify(parent.clips)!==JSON.stringify(config.clips))throw Error('Archive parent clips disagree with config');
  if(!timeline.project_id||!timeline.timeline_id||!parent.name||!manifest.name)throw Error('Archive project or timeline identity is missing');
  const mediaByHash=new Map(media.map(m=>[m.sha256,m]));
  await mkdir(join(directory,'media'),{recursive:true});
  for(const [name,asset] of Object.entries(registry.assets)){
   const hash=String(asset.media_id||'').replace(/^sha256:/,'');const item=mediaByHash.get(hash);
   if(!item)throw Error(`Asset ${name} has no verified embedded media`);
   const ext=({'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg','image/webp':'webp','audio/mpeg':'mp3','audio/wav':'wav'})[item.media_type];
   if(!ext)throw Error(`Asset ${name} has unsupported media type ${item.media_type}`);
   const file=`${hash}.${ext}`,path=join(directory,'media',file);let handle;
   try{handle=await open(path,'wx');let count=0;const digest=createHash('sha256');for(let offset=0;offset<item.size;offset+=262144){const chunk=await page.evaluate(([h,o])=>window.astridWorkspaceLoader.chunk(h,o,262144),[hash,offset]);const bytes=Buffer.from(chunk,'base64');count+=bytes.length;digest.update(bytes);await handle.writeFile(bytes);}if(count!==item.size||digest.digest('hex')!==hash)throw Error(`Staged media ${name} failed integrity verification`);}
   catch(e){if(e.code!=='EEXIST')throw e;const digest=createHash('sha256');let count=0;for await(const chunk of createReadStream(path)){count+=chunk.length;digest.update(chunk);}if(count!==item.size||digest.digest('hex')!==hash)throw Error(`Existing staged media ${name} failed integrity verification`);}
   finally{await handle?.close();}
   Object.assign(asset,{file:`./demos/${id}/media/${file}`,type:item.media_type,filename:item.original_name||file,content_sha256:hash});
  }
  const profiles={};const used=new Set();for(const [name,asset] of Object.entries(registry.assets)) {
   const matches=transcripts.filter(t=>t.content.media_id.replace(/^sha256:/,'')===String(asset.media_id).replace(/^sha256:/,''));
   if(matches.length>1)throw Error(`Asset ${name} has multiple transcript sources, unsupported by this demo host`);
   if(matches.length){profiles[name]={transcript:matches[0].content};used.add(matches[0]);}delete asset.media_id;
  }
  if(used.size!==transcripts.length)throw Error('Archive transcript is not associated with a registered asset');
  const fps=config.output.fps,rawStart=Number(startArg||0),rawSeconds=secondsArg?Number(secondsArg):6;
  if(!Number.isFinite(rawStart)||rawStart<0||!Number.isFinite(rawSeconds)||rawSeconds<=0)throw Error('Invalid timeline window');
  const start=Math.round(rawStart*fps)/fps,seconds=Math.round(rawSeconds*fps)/fps;
  const archiveWorkspace={id:timeline.project_id,projectName:manifest.name,timelineId:timeline.timeline_id,timelineName:parent.name,seed:{config,registry},profiles};
  const analysis=await page.evaluate(w=>window.astridWorkspaceLoader.analyze(w),archiveWorkspace);
  const extent=analysis.durationFrames/fps;
  if(secondsArg&&start+seconds>extent+1e-9)throw Error('Requested window is outside the timeline');
  const duration=Math.min(seconds,extent-start);if(duration<=0)throw Error('Requested window is outside the timeline');
  const workspace=archiveWorkspace;
  if(spec)spec.workspace=workspace;else spec={id,title:manifest.name||parent.name||id,fps,canvas:{width:1600,height:900},workspace,panels:{inspector:'host:properties'},duration,poses:[{at:0,layout:'dock',panel:'inspector',lanes:[]}],playback:[{at:0,action:'seek',to:start},{at:0,action:'play'}]};
 } else {
  if(spec.workspace?.example){if(spec.workspace.example!=='light-study-v1')throw Error(`Unknown workspace example ${spec.workspace.example}`);spec.workspace=await page.evaluate(()=>window.astridWorkspaceLoader.example());}
  else {}
 }
 for(const [name,asset] of Object.entries(spec.workspace.seed.registry?.assets??{})){
  const file=asset.file;if(!file)continue;
  if(typeof file!=='string')throw Error(`Asset ${name} has an unsupported file locator`);
  if(file.startsWith('/'))continue;
  if(file.includes('\\')||file.includes('?')||file.includes('#')||/^[a-z]+:/i.test(file))throw Error(`Asset ${name} has an unsupported file locator`);
  const prefix=`./demos/${id}/`;const local=file.startsWith(prefix)?file.slice(prefix.length):file;
  const rel=relative(directory,resolve(directory,local));if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error(`Asset ${name} escapes its fixture`);
  asset.file=prefix+rel.split('\\').join('/');
 }
 const config=spec.workspace.seed.config,registry=spec.workspace.seed.registry?.assets??{};
 const sourceTracks=new Set((config.tracks??[]).filter(t=>t.role==='source').map(t=>t.id));
 const needed=new Set((config.clips??[]).filter(c=>!sourceTracks.has(c.track)&&c.asset).map(c=>c.asset));
 for(const revision of spec.timeline?.revisions??[])for(const edit of revision.clips??[]){const clip=(config.clips??[]).find(item=>item.id===edit.id);if(edit.asset&&(!clip||!sourceTracks.has(clip.track)))needed.add(edit.asset);}
 for(const id of needed){const asset=registry[id];if(!asset?.file||! /^(video|image)\//.test(asset.type??''))continue;const base=asset.file.startsWith('/')?join(app,'public'):directory;const name=asset.file.startsWith('/')?asset.file.slice(1):asset.file.replace(new RegExp(`^\\./demos/${spec.id}/`),'');const path=resolve(base,name),rel=relative(base,path);if(!rel||rel.startsWith('..')||isAbsolute(rel)||!(await stat(path)).isFile())throw Error(`Asset ${id} has no readable fixture file`);}
 const hasEffectsExtensions=await page.evaluate(id=>window.astridWorkspaceLoader.hasEffectsExtensions(id),id);
 const analysis=await page.evaluate(({workspace,options})=>window.astridWorkspaceLoader.analyze(workspace,options),{workspace:spec.workspace,options:{modern:'poses' in spec,nativeExtensions:spec.nativeExtensions??[],hasEffectsExtensions,timeline:spec.timeline}});
 await writeFile(join(directory,'.workspace-inspection.json'),JSON.stringify(analysis));
 if(archivePath||spec.workspace?.seed&& !archiveArg)await writeFile(join(directory,'definition.ts'),`export default ${JSON.stringify(spec)};\n`);
} finally {await browser.close();}
