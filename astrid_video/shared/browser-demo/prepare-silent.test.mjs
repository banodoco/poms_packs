import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('silent projection records source audio omissions without touching fixture media',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'astrid-silent-test-'));
 try {
  await mkdir(join(dir,'silent-media'));await writeFile(join(dir,'silent-media','authored.txt'),'original');
  const spec={workspace:{seed:{config:{tracks:[{id:'ref',role:'source',kind:'audio'}],clips:[{id:'a',track:'ref',asset:'managed'}]},registry:{assets:{managed:{type:'audio/wav',media_id:'sha256:declared'}}}}},timeline:{buildUp:{initial:['a'],order:['a']},revisions:[{at:1,clips:[{id:'a',at:2}]}]}};
  await writeFile(join(dir,'definition.ts'),`export default ${JSON.stringify(spec)};`);
  execFileSync(process.execPath,['--experimental-strip-types',fileURLToPath(new URL('./prepare-silent.mjs',import.meta.url)),dir,dir,'demo']);
  const info=JSON.parse(await readFile(join(dir,'capture-audio.json'),'utf8'));
  assert.deepEqual(info.omittedTracks,['ref']);assert.deepEqual(info.omittedCues,[{revision:1,clipIds:['a']},{buildUp:'initial',clipIds:['a']},{buildUp:'order',clipIds:['a']}]);
  assert.equal(info.omittedAssets[0].unavailable,true);assert.equal(info.omittedAssets[0].declaredDigest,'sha256:declared');
  assert.equal(await readFile(join(dir,'silent-media','authored.txt'),'utf8'),'original');
 }finally{await rm(dir,{recursive:true,force:true});}
});
