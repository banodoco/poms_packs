import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

// Use the installed Draft 2020-12 validator, not a home-grown schema checker.
const schema=fileURLToPath(new URL('./app-demo.schema.json',import.meta.url));
function validate(spec) {
 const script=`import json,sys\nfrom jsonschema import Draft202012Validator\nschema=json.load(open(sys.argv[1]))\nDraft202012Validator.check_schema(schema)\nerrors=list(Draft202012Validator(schema).iter_errors(json.load(sys.stdin)))\nfor error in errors: print(error.message)\nsys.exit(bool(errors))`;
 const result=spawnSync('python3',['-c',script,schema],{input:JSON.stringify(spec),encoding:'utf8'});
 if(result.status!==0 && result.status!==1) throw Error(result.stderr || `validator exited ${result.status}`);
 return result.status===0;
}
const workspace={id:'demo',projectName:'Demo',timelineId:'edit',timelineName:'Edit',seed:{config:{tracks:[],clips:[]}}};
const modern={id:'demo',title:'Demo',fps:24,canvas:{width:1600,height:900},workspace,panels:{inspector:'host:properties'},duration:20,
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

test('density is positive in both grammars and legacy extension fields do not leak into modern scripts',()=>{
 for(const base of [modern,legacy]) {
  assert.ok(validate({...base,deviceScaleFactor:2}));
  for(const value of [0,-1,'2']) assert.equal(validate({...base,deviceScaleFactor:value}),false);
 }
 const lane={kindId:'astrid.demo.beats',schemaRef:'astrid.demo_beats/v1',shape:'point',items:[]};
 const prototypes={extensionId:'haus.astrid.marketing-demo',looksPanelId:'looks',looks:[{name:'Original',filter:'none'}],cottageTrack:{width:480,height:274,boxes:[[264,423,205,52,36]]}};
 assert.ok(validate({...legacy,lanes:{beats:lane},prototypes}));
 assert.equal(validate({...modern,lanes:{beats:lane}}),false);
 assert.equal(validate({...modern,prototypes}),false);
 assert.equal(validate({...legacy,lanes:{beats:{...lane,unknown:true}}}),false);
});

test('unchanged Lantern Valley definition validates when the marketing checkout is supplied', {skip:!process.env.ASTRID_TEST_LANTERN_DEFINITION},()=>{
 const result=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',
  'const {default:d}=await import(process.argv[1]); process.stdout.write(JSON.stringify(d))',
  pathToFileURL(process.env.ASTRID_TEST_LANTERN_DEFINITION).href],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 assert.ok(validate(JSON.parse(result.stdout)));
});


test('archive workspaces, panel registry and output filenames have explicit shapes',()=>{
 assert.ok(validate({...modern,workspace:{archive:'fixtures/film.astrid'},outputFile:'film-01.mp4'}));
 for(const workspace of [{archive:'film.zip'},{archive:'film.astrid',extra:true},{archive:'film.astrid',example:'light-study-v1'}]) assert.equal(validate({...modern,workspace}),false);
 const noPanels=structuredClone(modern);delete noPanels.panels;assert.equal(validate(noPanels),false);
 for(const outputFile of ['../film.mp4','Film.mp4','film.mov','film.mp4/other']) assert.equal(validate({...modern,outputFile}),false);
});


test('each lane supplies a transcript or both schema and source items',()=>{
 for(const base of [modern,legacy]) {
  assert.ok(validate({...base,lanes:{words:{kindId:'astrid.transcript',transcript:true}}}));
  assert.ok(validate({...base,lanes:{beats:{kindId:'beats',schemaRef:'astrid.beats/v1',items:[]}}}));
  assert.ok(validate({...base,lanes:{words:{kindId:'astrid.transcript',transcript:true,schemaRef:'astrid.words/v1',items:[]}}}));
  for(const lane of [{kindId:'beats'},{kindId:'beats',schemaRef:'astrid.beats/v1'}]) assert.equal(validate({...base,lanes:{beats:lane}}),false);
 }
});

test('the App cue set uses running and rejects waiting',()=>{
 assert.ok(validate(changed(['chat','actions',0,'status'],'running')));
 assert.equal(validate(changed(['chat','actions',0,'status'],'waiting')),false);
});
