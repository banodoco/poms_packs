/** A sandbox frame catches silently and is removed independently of child cooperation. */
import assert from 'node:assert/strict';
import {cp,mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-silent-frame.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));
const demo=join(out,'fixtures','passing-shapes');await mkdir(join(out,'fixtures'),{recursive:true});await cp(join(fixtures,'passing-shapes'),demo,{recursive:true,errorOnExist:true,force:false});
const child=`<meta http-equiv="Content-Security-Policy" content="script-src 'unsafe-inline'; require-trusted-types-for 'script'"><script>try{setTimeout('window.executed=true',0)}catch(e){}</script>`;
const effect=`let mounted=false;export function paint(){if(mounted)return;mounted=true;const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.srcdoc=${JSON.stringify(child)};frame.onload=()=>{frame.remove();console.error('apd2-silent-frame-removed')};document.body.append(frame)}`;
await writeFile(join(demo,'effects.tsx'),effect);
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const result=spawnSync('bash',[launcher,app,join(out,'capture'),'full','--demo','passing-shapes'],{encoding:'utf8',maxBuffer:16*1024*1024,env:{...process.env,ASTRID_DEMO_FIXTURES:join(out,'fixtures'),ASTRID_DEMO_STEPPED_CLOCK:'1'}});
const output=(result.stdout??'')+(result.stderr??'');await writeFile(join(out,'capture.log'),output);await writeFile(join(out,'exit.txt'),String(result.status)+'\n');
if(result.error)throw result.error;
assert.notEqual(result.status,0);assert.match(output,/Demo passing-shapes: unsupported scene with iframe/);
const diagnostic=JSON.parse(await readFile(join(out,'capture','smoke','diagnostics.json'),'utf8'));
assert.ok(diagnostic.frameEvents.length>0);assert.ok(diagnostic.errors.includes('apd2-silent-frame-removed'));assert.deepEqual(diagnostic.unsupportedCalls,[]);
for(const path of [join(out,'capture','smoke','smoke-receipt.json'),join(out,'capture','full','receipt.json'),join(out,'capture','full','passing-shapes.mp4')]){
 let exists=true;try{await access(path)}catch{exists=false}assert.equal(exists,false,`Unexpected success artifact: ${path}`);
}
console.log(`PASS: silently caught string timer and independently removed iframe rejected; no success receipt or MP4 (inner exit ${result.status})`);
