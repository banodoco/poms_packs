import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Use the installed Draft 2020-12 validator, not a home-grown schema checker.
const schema=fileURLToPath(new URL('./app-demo.schema.json',import.meta.url));
function validate(spec) {
 const script=`import json,sys\nfrom jsonschema import Draft202012Validator\nschema=json.load(open(sys.argv[1]))\nDraft202012Validator.check_schema(schema)\nerrors=list(Draft202012Validator(schema).iter_errors(json.load(sys.stdin)))\nfor error in errors: print(error.message)\nsys.exit(bool(errors))`;
 const result=spawnSync('python3',['-c',script,schema],{input:JSON.stringify(spec),encoding:'utf8'});
 if(result.status!==0 && result.status!==1) throw Error(result.stderr || `validator exited ${result.status}`);
 return result.status===0;
}
const workspace={id:'demo',projectName:'Demo',timelineId:'edit',timelineName:'Edit',seed:{config:{tracks:[],clips:[]}}};
const modern={id:'demo',title:'Demo',fps:24,canvas:{width:1600,height:900},workspace,duration:20,
 poses:[{at:0,name:'workspace',layout:'dock',panel:'inspector',lanes:[]},{at:4,layout:'compact',panel:'inspector',lanes:['words'],transition:{duration:.5}}],
 accents:[{at:4,target:'lane.words',effect:'spotlight',duration:1}],
 chat:{seed:42,messages:[{id:'prompt',role:'user',at:0,duration:2,text:'Assemble this film.'},{id:'reply',role:'assistant',at:3,duration:2,text:'I will check it.'}],actions:[{id:'slow',start:2,end:7,name:'assemble',status:'done'},{id:'fast',start:4,end:5,name:'check',status:'failed',result:'Failed'}]},
 timeline:{buildUp:{initial:['intro'],order:['outro']},revisions:[{at:8,duration:1,clips:[{id:'outro',at:4,duration:2,asset:'alternate'}]}]},
 playback:[{at:10,action:'seek',to:0},{at:11,action:'play'},{at:19,action:'pause'}]};
const legacy={id:'old',title:'Old',fps:24,canvas:{width:1600,height:900},workspace,panels:{inspector:'host:properties'},source:{id:'media',binding:'sha256:abc',fps:30,first:0,last:359,rate:1},views:{wide:{layout:'dock',panel:'inspector',lanes:[],preview:'standard',focus:'none'}},beats:[{id:'intro',view:'wide',frames:24,move:0,section:'',title:'',detail:''}]};
const changed=(path,value)=>{const copy=structuredClone(modern);let node=copy;for(const key of path.slice(0,-1))node=node[key];node[path.at(-1)]=value;return copy;};
test('validates authored script, example workspace and legacy adapter input',()=>{
 assert.ok(validate(modern));assert.ok(validate({...modern,workspace:{example:'light-study-v1'}}));assert.ok(validate(legacy));
});
test('rejects unknown fields and structurally invalid cues at every script layer',()=>{
 for(const invalid of [changed(['extra'],true),changed(['poses',0,'extra'],true),changed(['poses',1,'transition','extra'],1),changed(['accents',0,'effect'],'unknown'),changed(['chat','messages',0,'role'],'tool'),changed(['chat','actions',0,'status'],'success'),changed(['chat','actions',0,'extra'],1),changed(['timeline','buildUp','order'],['outro','outro']),changed(['timeline','revisions',0,'clips',0,'extra'],1),changed(['playback',0,'to'],-1),changed(['playback',1,'to'],1),changed(['workspace','unknown'],1),{...legacy,poses:modern.poses,duration:20}]) assert.equal(validate(invalid),false,JSON.stringify(invalid));
});
test('rejects missing seek target and nonpositive durations',()=>{
 const missing=structuredClone(modern);delete missing.playback[0].to;assert.equal(validate(missing),false);
 for(const path of [['duration'],['chat','messages',0,'duration'],['timeline','revisions',0,'duration'],['accents',0,'duration']]) assert.equal(validate(changed(path,0)),false);
});
