/** A prior output must be refused without modifying its contents. */
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const [appArg,fixturesArg,outArg,...extra]=process.argv.slice(2);
if(!appArg||!fixturesArg||!outArg||extra.length)throw Error('Usage: node test-output-reuse.mjs APP FIXTURES OUTPUT');
const [app,fixtures,out]=[appArg,fixturesArg,outArg].map(x=>resolve(x));
await mkdir(out,{recursive:false});await writeFile(join(out,'sentinel'),'preserve original\n');
const launcher=join(dirname(fileURLToPath(import.meta.url)),'local.sh');
const result=spawnSync('bash',[launcher,app,out,'full','--demo','passing-shapes'],{encoding:'utf8',env:{...process.env,ASTRID_DEMO_FIXTURES:fixtures,ASTRID_DEMO_STEPPED_CLOCK:'1'}});
if(result.error)throw result.error;assert.notEqual(result.status,0);assert.match(result.stderr,/fresh, empty output directory/);
assert.equal(await readFile(join(out,'sentinel'),'utf8'),'preserve original\n');assert.deepEqual(await readdir(out),['sentinel']);
console.log(`PASS: existing output refused and preserved (inner exit ${result.status})`);
