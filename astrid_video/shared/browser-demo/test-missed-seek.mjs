/** Negative consumer fixture: retain the real native transcript click, but omit
 * its re-anchor signal. The capture must reject the resulting frame mismatch. */
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-missed-seek.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));
const destination=join(out,'fixtures','lantern-valley');
await mkdir(join(out,'fixtures'),{recursive:true});
await cp(join(fixtures,'lantern-valley'),destination,{recursive:true,errorOnExist:true,force:false});
const hook=join(destination,'capture.mjs'),original=await readFile(hook,'utf8');
const needle='return true; // The native click seeks';
if(!original.includes(needle)||original.indexOf(needle)!==original.lastIndexOf(needle))throw Error('Expected one authored seek signal');
await writeFile(hook,original.replace(needle,'return false; // Negative fixture intentionally omits the re-anchor signal'));
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const result=spawnSync('bash',[launcher,app,join(out,'capture'),'smoke','--demo','lantern-valley'],{encoding:'utf8',maxBuffer:16*1024*1024,env:{...process.env,ASTRID_DEMO_FIXTURES:join(out,'fixtures'),ASTRID_DEMO_STEPPED_CLOCK:'1'}});
const output=(result.stdout??'')+(result.stderr??'');await writeFile(join(out,'capture.log'),output);await writeFile(join(out,'exit.txt'),String(result.status)+'\n');
if(result.error)throw result.error;
if(result.status===0||!output.includes('Playback frame mismatch at output 73: expected 32, presented 31'))throw Error(`Negative capture did not fail closed as expected (exit ${result.status}); see ${join(out,'capture.log')}`);
console.log(`PASS: missed authored seek rejected (inner exit ${result.status}); ${join(out,'capture.log')}`);
