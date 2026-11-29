/** A child frame appears only at the last frame of full, after smoke succeeded. */
import assert from 'node:assert/strict';
import {cp,mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-late-frame.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));
const demo=join(out,'fixtures','passing-shapes');await mkdir(join(out,'fixtures'),{recursive:true});await cp(join(fixtures,'passing-shapes'),demo,{recursive:true,errorOnExist:true,force:false});
const definition=join(demo,'definition.ts');let source=await readFile(definition,'utf8');
const needle="{id:'outro',view:'combined',frames:32,move:12,";assert.ok(source.includes(needle));
source=source.replace(needle,"{id:'outro',view:'combined',frames:32,move:12,interaction:'late',");await writeFile(definition,source);
const marker=join(out,'smoke-completed-marker');
await writeFile(join(demo,'capture.mjs'),`import {existsSync,writeFileSync} from 'node:fs';\nconst marker=${JSON.stringify(marker)};\nexport function createInteractions({page}){const full=existsSync(marker);if(!full)writeFileSync(marker,'smoke');return {late:{async beforeFrame(plan){if(full&&plan.frame===167){await page.evaluate(()=>{for(let i=0;i<8;i++){const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');f.srcdoc='<script>1<\\/script>';document.body.append(f);f.remove()}})}return false}}}}`);
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const result=spawnSync('bash',[launcher,app,join(out,'capture'),'full','--demo','passing-shapes'],{encoding:'utf8',maxBuffer:16*1024*1024,env:{...process.env,ASTRID_DEMO_FIXTURES:join(out,'fixtures'),ASTRID_DEMO_STEPPED_CLOCK:'1'}});
const output=(result.stdout??'')+(result.stderr??'');await writeFile(join(out,'capture.log'),output);await writeFile(join(out,'exit.txt'),String(result.status)+'\n');
if(result.error)throw result.error;assert.notEqual(result.status,0);assert.match(output,/Demo passing-shapes: unsupported scene with iframe/);assert.match(output,/Captured 144 outro/);
const diagnostic=JSON.parse(await readFile(join(out,'capture','full','diagnostics.json'),'utf8'));assert.ok(diagnostic.frameEvents.length>0);
for(const path of [join(out,'capture','smoke','smoke-receipt.json'),join(out,'capture','smoke','smoke-receipt.pending.json'),join(out,'capture','full','receipt.json'),join(out,'capture','full','receipt.pending.json'),join(out,'capture','full','passing-shapes.mp4'),join(out,'capture','full','.astrid-pending.mp4')]){let exists=true;try{await access(path)}catch{exists=false}assert.equal(exists,false,`Unexpected success artifact: ${path}`)}
console.log(`PASS: last-frame iframe in full rejected; smoke and full receipts and MP4 absent (inner exit ${result.status})`);
