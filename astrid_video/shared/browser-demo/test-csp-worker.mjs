/** Characterize browser workers with no added policy and with an original denial. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
const [app,...extra]=process.argv.slice(2);if(!app||extra.length)throw Error('Usage: node test-csp-worker.mjs APP');
const {chromium}=createRequire(join(resolve(app),'package.json'))('@playwright/test');
const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
try{
 for(const [denyOriginal,kind] of [[false,'blob'],[false,'http'],[false,'data'],[true,'blob']]){
  const context=await browser.newContext();const page=await context.newPage();
  await page.route('**/*',route=>route.request().url().endsWith('/worker.js') ? route.fulfill({status:200,headers:{'content-type':'application/javascript'},body:"postMessage('worker-ran')"}) : route.fulfill({status:200,headers:{'content-type':'text/html',...(denyOriginal?{'content-security-policy':"worker-src 'none'"}:{})},body:'<!doctype html><title>worker test</title>'}));
  await page.goto('http://example.test/');
  const result=await page.evaluate(kind=>new Promise(resolve=>{let violations=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));let url=kind==='blob'?URL.createObjectURL(new Blob(["postMessage('worker-ran')"],{type:'text/javascript'})):kind==='http'?'/worker.js':"data:text/javascript,postMessage('worker-ran')";let w=new Worker(url);w.onmessage=e=>{w.terminate();URL.revokeObjectURL(url);resolve({message:e.data,violations})};w.onerror=()=>setTimeout(()=>{w.terminate();URL.revokeObjectURL(url);resolve({message:null,violations})},50);setTimeout(()=>resolve({message:'timeout',violations}),1500)}));
  if(denyOriginal){assert.equal(result.message,null);assert.ok(result.violations.includes('worker-src'));}else{assert.equal(result.message,'worker-ran');assert.deepEqual(result.violations,[]);}
  console.log(`PASS: ${denyOriginal?'original worker-src none remains enforced':kind+' worker executes with no added policy'}`,JSON.stringify(result));await context.close();
 }
}finally{await browser.close()}
