/** Real mounted demo composer proof in both App themes. */
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const [appArg,outArg]=process.argv.slice(2);
if(!appArg||!outArg)throw Error('Usage: test-composer.mjs APP OUTPUT');
const app=resolve(appArg),out=resolve(outArg),fixtures=join(out,'fixtures'),here=fileURLToPath(new URL('.',import.meta.url));
const {chromium}=createRequire(join(app,'package.json'))('@playwright/test');
await mkdir(join(fixtures,'audit-check'),{recursive:true});
const fixture={id:'audit-check',title:'Composer proof',fps:24,canvas:{width:1600,height:900},
 workspace:{id:'composer-project',projectName:'Composer proof',timelineId:'composer',timelineName:'Composer',seed:{
  config:{output:{resolution:'1280x720',fps:30,file:'out.mp4'},tracks:[{id:'film',kind:'visual',label:'Film'}],clips:[{id:'clip',track:'film',clipType:'media',at:0,hold:12,asset:'shapes'}]},
  registry:{assets:{shapes:{file:'/astrid/light-study/passing-shapes.mp4',type:'video/mp4',duration:12,resolution:'1280x720'}}}}},
 panels:{inspector:'host:properties'},duration:2,poses:[{at:0,layout:'dock',panel:'inspector',lanes:[]}],
 chat:{seed:1,messages:[{id:'prompt',role:'user',at:0,duration:1,text:'Show the moving shapes clearly.'}],actions:[]}};
await writeFile(join(fixtures,'audit-check','definition.ts'),`export default ${JSON.stringify(fixture)};\n`);
const server=spawn('bash',[join(here,'local.sh'),app,join(out,'server'),'serve','--demo','audit-check'],{env:{...process.env,ASTRID_DEMO_FIXTURES:fixtures,ASTRID_DEMO_PORT:process.env.ASTRID_DEMO_PORT??'12261'},stdio:['ignore','pipe','pipe']});
let logs='',url;
const ready=new Promise((resolveReady,reject)=>{
 const timer=setTimeout(()=>reject(Error('Demo server startup timed out')),120000);
 const accept=chunk=>{logs+=chunk.toString();const match=logs.match(/Astrid demo is available at (http:\/\/\S+)/);if(match){clearTimeout(timer);resolveReady(match[1]);}};
 server.stdout.on('data',accept);server.stderr.on('data',accept);server.once('exit',code=>{clearTimeout(timer);reject(Error(`Demo server exited ${code}: ${logs}`));});
});
let browser;
try {
 url=await ready;browser=await chromium.launch({channel:process.env.ASTRID_DEMO_BROWSER??'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const proof=[];
 for(const theme of ['dark','light']){
  const context=await browser.newContext({viewport:{width:1600,height:900}}),page=await context.newPage();const target=new URL(url);target.searchParams.set('theme',theme);target.searchParams.set('stepped','1');
  await page.goto(target.href,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__astridImportableDemo?.ready(),null,{timeout:120000});
  const text='Show the moving shapes clearly.';
  await page.evaluate(draft=>window.__astridImportableDemo.applyFrame({conversation:[],draft,patch:null,timeline:null}),text);
  const box=page.getByRole('textbox',{name:'Message'});await box.waitFor({state:'visible'});await page.waitForFunction(expected=>document.querySelector('textarea[aria-label="Message"]')?.value===expected,text);
  const details=await box.evaluate(element=>{const style=getComputedStyle(element);return {color:style.color,background:style.backgroundColor,fontSize:style.fontSize,readOnly:element.readOnly,value:element.value,width:element.getBoundingClientRect().width};});
  const rgb=value=>{const values=value.match(/[\d.]+/g)?.map(Number);if(!values||values.length<3)throw Error(`Unexpected color ${value}`);return values.slice(0,3);};
  const luminance=value=>rgb(value).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const a=luminance(details.color),b=luminance(details.background),contrast=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  assert.ok(contrast>=4.5,`${theme} composer contrast ${contrast}`);assert.equal(details.readOnly,true);assert.equal(details.value,text);assert.ok(details.width>150);
  await page.screenshot({path:join(out,`${theme}.png`)});
  await page.evaluate(message=>window.__astridImportableDemo.applyFrame({conversation:[{kind:'message',key:'prompt',turn:{role:'user',content:message,timestamp:'1970-01-01T00:00:00.000Z'}}],draft:'',patch:null,timeline:null}),text);
  await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Message"]')?.value==='');await page.getByText(text,{exact:true}).waitFor({state:'visible'});
  proof.push({theme,...details,contrast});await context.close();
 }
 await writeFile(join(out,'composer-proof.json'),JSON.stringify(proof,null,2)+'\n');console.log(JSON.stringify(proof));
}finally{await browser?.close();server.kill('SIGTERM');await new Promise(resolveDone=>{if(server.exitCode!==null)return resolveDone();server.once('exit',resolveDone);setTimeout(resolveDone,5000);});await writeFile(join(out,'server.log'),logs);}
