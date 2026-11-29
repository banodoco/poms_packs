import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {resolve,join} from 'node:path';
import {loadDemo,createRegistry} from './plan.mjs';
const [directory,id,app]=process.argv.slice(2),d=await loadDemo(directory,id),{config,registry}=d.workspace.seed;
const hash=async path=>{const digest=createHash('sha256');for await(const chunk of createReadStream(path))digest.update(chunk);return digest.digest('hex');};
const assets=[];for(const [id,asset] of Object.entries(registry?.assets??{})){
 let sha256=null;if(asset.file){const file=asset.file.startsWith('/')?join(app,'public',asset.file):resolve(directory,asset.file.replace(new RegExp(`^\\./demos/${d.id}/`),''));sha256=await hash(file);}
 assets.push({id,sha256});
}
const {readFile}=await import('node:fs/promises');const analysis=JSON.parse(await readFile(join(directory,'.workspace-inspection.json'),'utf8'));const clips=analysis.clips;
process.stdout.write(JSON.stringify({tracks:analysis.tracks,clips,assets,anchors:createRegistry(d).anchors,...(process.env.ASTRID_DEMO_INSPECT_WORKSPACE==='1'?{workspace:d.workspace}: {})},null,2)+'\n');
