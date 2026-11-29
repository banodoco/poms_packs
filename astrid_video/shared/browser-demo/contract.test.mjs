import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,symlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {assertAppContract,assertAppPatchAudit} from './plan.mjs';

const app=process.env.ASTRID_APP_CHECKOUT;
test('contract preflight accepts the real App and fails closed on missing or changed capabilities',{skip:!app},async()=>{
 assert.equal(assertAppContract(app,'real-app').version,1);
 const tmp=await mkdtemp(join(tmpdir(),'astrid-contract-'));
 try{
  await mkdir(join(tmp,'src/app/demo'),{recursive:true});await writeFile(join(tmp,'package.json'),'{}');await symlink(join(app,'node_modules'),join(tmp,'node_modules'));
  const file=join(tmp,'src/app/demo/index.tsx');
  for(const content of ['',"export const contract={version:2,methods:[]} as const;", "// export const contract={version:1,methods:['ready','setView','applyPatch','play','pause','seek','selectClip','focus','currentTime']}\nexport const x=1;"]){
   await writeFile(file,content);assert.throws(()=>assertAppContract(tmp,'old-sha'),/old-sha.*e895952/);
  }
 }finally{await rm(tmp,{recursive:true,force:true});}
});

test('modern patch audit rejects old App before capture while legacy contract remains supported',{skip:!app},async()=>{
 assert.doesNotThrow(()=>assertAppPatchAudit(app,'new-app'));
 const old=process.env.ASTRID_OLD_APP_CHECKOUT;
 if(old){assert.doesNotThrow(()=>assertAppContract(old,'old-app'));assert.throws(()=>assertAppPatchAudit(old,'old-app'),/old-app.*patch-audit.*1d4e0fc/);}
});
