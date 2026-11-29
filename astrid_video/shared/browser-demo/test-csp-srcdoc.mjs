/** Chromium's frame-src 'none' does not block an opaque srcdoc frame. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
const [app,...extra]=process.argv.slice(2);if(!app||extra.length)throw Error('Usage: node test-csp-srcdoc.mjs APP');
const {chromium}=createRequire(join(resolve(app),'package.json'))('@playwright/test');
const browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER||'chrome',headless:true});
try{
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({status:200,headers:{'content-type':'text/html','content-security-policy':"frame-src 'none'; child-src 'none'"},body:`<script>window.violations=[];addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));addEventListener('message',()=>window.srcdocRan=true);</script><iframe sandbox="allow-scripts" srcdoc="<script>parent.postMessage('ran','*')<\/script>"></iframe>`}));
 await page.goto('http://example.test/');await page.waitForFunction(()=>window.srcdocRan===true,null,{timeout:5000});
 const state=await page.evaluate(()=>({ran:window.srcdocRan,violations:window.violations}));assert.equal(state.ran,true);assert.deepEqual(state.violations,[]);
 console.log('PASS: srcdoc executed despite frame-src and child-src none; no policy violation',JSON.stringify(state));
}finally{await browser.close()}
