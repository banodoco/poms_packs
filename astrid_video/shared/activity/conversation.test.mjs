import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileConversation,conversationFrame} from './conversation.ts';
import {compileActivity,activityFrame} from './model.ts';
import {compileTimeline,timelineFrame,validateRevisionMedia} from '../timeline/model.ts';

test('seeded typing and streaming, overlapping actions pair by id and retain failure',()=>{
 const plan=compileConversation({seed:42,fps:10,frames:100,messages:[{id:'prompt',role:'user',at:0,duration:2,text:'Create a short film, please.'},{id:'reply',role:'assistant',at:3,duration:3,text:'I will assemble it. Then review.'}],actions:[{id:'slow',start:2,end:7,name:'assemble',status:'done',result:'Ready'},{id:'fast',start:4,end:5,name:'render',status:'failed',result:'Failed'}]});
 assert.deepEqual(conversationFrame(plan,45),conversationFrame(plan,45));
 assert.ok(conversationFrame(plan,10)[0].turn.content.length<plan.messages[0].text.length);
 assert.ok(conversationFrame(plan,40).find(x=>x.key==='reply').turn.content.length<plan.messages[1].text.length);
 const actions=conversationFrame(plan,55).filter(x=>x.kind==='tool_group');assert.equal(actions[0].pairs[0].result,null);assert.equal(actions[1].pairs[0].result.tool_call_id,'fast');assert.equal(actions[1].pairs[0].result.tool_status,'failed');
 assert.throws(()=>compileConversation({...plan,actions:[{...plan.actions[0],end:1}]}));
 assert.throws(()=>compileConversation({...plan,extra:true}));
});
test('activity pacing is opt-in and deterministic',()=>{
 const input={request:'Test',events:[{id:'e',at:0,duration:2,text:'A short sentence.' ,reveals:['c']}],output:{kind:'cards',cards:[{id:'c',kind:'text',label:'Card',text:'Ready'}]}};
 const old=compileActivity(input,1280,720,30,150),paced=compileActivity({...input,pacing:{seed:7}},1280,720,30,150);
 assert.equal(activityFrame(old,3).events[0].text.length,5);assert.deepEqual(activityFrame(paced,20),activityFrame(paced,20));assert.equal(activityFrame(paced,60).events[0].text,input.events[0].text);
});
test('build-up order and successive revisions are sampled deterministically',()=>{
 const input={timelineDuration:10,tracks:[{id:'t',label:'Track'}],clips:[{id:'b',track:'t',at:5,duration:2,label:'B',kind:'label'},{id:'a',track:'t',at:0,duration:2,label:'A',kind:'label'}],assemblySeconds:2,travelSeconds:.5,buildUp:{},revisions:[{at:2.5,duration:1,clips:[{id:'a',at:1,label:'A1'}]},{at:4,duration:1,clips:[{id:'a',duration:1,label:'A2'}]}]};
 const c=compileTimeline(input,'assemble',1280,720,30,240);assert.equal(c.clips.find(x=>x.id==='a').arrival,.5);assert.equal(c.clips.find(x=>x.id==='b').arrival,2);assert.equal(timelineFrame(c,0).blocks.some(x=>x.id==='b'),false);
 assert.equal(timelineFrame(c,110).blocks.find(x=>x.id==='a').label,'A1');assert.equal(timelineFrame(c,160).blocks.find(x=>x.id==='a').label,'A2');assert.deepEqual(timelineFrame(c,135),timelineFrame(c,135));
 const reversed=compileTimeline({...input,buildUp:{order:['b','a']}},'assemble',1280,720,30,240);assert.equal(reversed.clips.find(x=>x.id==='b').arrival,.5);assert.equal(reversed.clips.find(x=>x.id==='a').arrival,2);
 const authored=compileTimeline({...input,buildUp:{initial:['b'],order:['a']}},'assemble',1280,720,30,240);assert.equal(timelineFrame(authored,0).blocks.find(x=>x.id==='b').p,1);
 assert.throws(()=>compileTimeline({...input,buildUp:{order:['a','missing']}},'assemble',1280,720,30,240));assert.throws(()=>compileTimeline({...input,revisions:[input.revisions[0],{...input.revisions[1],at:3}]},'assemble',1280,720,30,240));
});

test('a subsequent revision starts at the preceding geometry',()=>{
 const c=compileTimeline({timelineDuration:10,tracks:[{id:'t',label:'T'}],clips:[{id:'a',track:'t',at:0,duration:1,label:'A',kind:'label'}],assemblySeconds:1,travelSeconds:.5,revisions:[{at:2,duration:1,clips:[{id:'a',at:3}]},{at:4,duration:1,clips:[{id:'a',at:5}]}]},'assemble',1280,720,30,210);
 assert.deepEqual(timelineFrame(c,120).blocks[0].box,timelineFrame(c,119).blocks[0].box);
});
test('all revision media and source windows are preflighted',()=>{
 const base={timelineDuration:10,tracks:[{id:'t',label:'T'}],clips:[{id:'a',track:'t',at:0,duration:1,label:'A',kind:'video',asset:'original'}],assemblySeconds:1,travelSeconds:.5,mediaBindings:{original:'original',short:'short'},__astridMedia:{original:{src:'original.mp4',kind:'video',duration:10},short:{src:'short.mp4',kind:'video',duration:2}},revisions:[{at:2,duration:1,clips:[{id:'a',label:'first'}]},{at:4,duration:1,clips:[{id:'a',asset:'missing'}]}]};

 assert.throws(()=>validateRevisionMedia(compileTimeline(base,'assemble',1280,720,30,210),base,30),/Unresolved/);
 const tooLong={...base,revisions:[base.revisions[0],{at:4,duration:1,clips:[{id:'a',asset:'short',duration:3}]}]};
 assert.throws(()=>validateRevisionMedia(compileTimeline(tooLong,'assemble',1280,720,30,210),tooLong,30),/duration/);
});
test('assistant streams in seeded chunks',()=>{
 const base={seed:21,fps:60,frames:240,messages:[{id:'reply',role:'assistant',at:0,duration:3,text:'The quick brown fox jumps over the lazy dog and keeps on running.'}],actions:[]};
 const lengths=Array.from({length:180},(_,frame)=>conversationFrame(compileConversation(base),frame)[0].turn.content.length);
 assert.ok(lengths.some((v,i)=>i>0&&v-lengths[i-1]>=2),'reply must arrive in chunks');
 assert.notDeepEqual(lengths,Array.from({length:180},(_,frame)=>conversationFrame(compileConversation({...base,seed:22}),frame)[0].turn.content.length));
});
test('waiting actions stay pending instead of finished',()=>{
 const c=compileConversation({seed:1,fps:10,frames:30,messages:[],actions:[{id:'w',start:0,end:1,name:'Wait',status:'waiting'}]});
 assert.equal(conversationFrame(c,15)[0].pairs[0].result,null);
});
test('conversation rejects invalid ids and events invisible at every frame; timestamps are ISO',()=>{
 const base={seed:1,fps:10,frames:20,messages:[{id:'m',role:'user',at:0,duration:1,text:'Hello'}],actions:[]};
 for(const id of [undefined,null,123])assert.throws(()=>compileConversation({...base,messages:[{...base.messages[0],id}]}));
 assert.throws(()=>compileConversation({...base,actions:[{id:'a',start:1.99,end:2,name:'Late',status:'done'}]}));
 assert.equal(conversationFrame(compileConversation(base),0)[0].turn.timestamp,'1970-01-01T00:00:00.000Z');
});
test('new model inputs reject unknown or null values and ambiguous revisions',()=>{
 const base={timelineDuration:10,tracks:[{id:'t',label:'T'}],clips:[{id:'a',track:'t',at:0,duration:1,label:'A',kind:'label'}],assemblySeconds:1,travelSeconds:.5};
 const compile=x=>compileTimeline({...base,...x},'assemble',1280,720,30,210);
 for(const x of [{buildUp:false},{buildUp:null},{revisions:null},{revisions:[{at:2,duration:1,clips:[{id:'a'}],unknown:1}]},{revisions:[{at:2,duration:1,clips:[{id:'a',unknown:1}]}]},{revision:{at:2,duration:1,clips:[{id:'a'}]},revisions:[]}])assert.throws(()=>compile(x));
 const activity={request:'Test',events:[{id:'e',at:0,duration:1,text:'Event',reveals:['c']}],output:{kind:'cards',cards:[{id:'c',kind:'text',label:'Card',text:'Ready'}]}};
 for(const pacing of [false,null])assert.throws(()=>compileActivity({...activity,pacing},1280,720,30,150));
});
test('adjacent decimal revisions meet at the exact frame and finalize',()=>{
 const c=compileTimeline({timelineDuration:10,tracks:[{id:'t',label:'T'}],clips:[{id:'a',track:'t',at:0,duration:1,label:'A',kind:'label'}],assemblySeconds:.3,travelSeconds:.1,revisions:[{at:.5,duration:.7,clips:[{id:'a',at:2,label:'first'}]},{at:1.2,duration:.2,clips:[{id:'a',at:3,label:'second'}]}]},'assemble',1280,720,10,30);
 assert.equal(timelineFrame(c,12).blocks[0].label,'first');assert.deepEqual(timelineFrame(c,12).blocks[0].box,c.compiledRevisions[0].changes.a.to);assert.equal(timelineFrame(c,14).blocks[0].label,'second');
});
test('decimal touching boundaries are accepted',()=>{
 const c=compileTimeline({timelineDuration:5,tracks:[{id:'t',label:'T'}],clips:[{id:'a',track:'t',at:0,duration:1,label:'A',kind:'label',initiallyDocked:true}],assemblySeconds:.3,travelSeconds:.1,revisions:[{at:.1,duration:.2,clips:[{id:'a',label:'first'}]},{at:.3,duration:.2,clips:[{id:'a',label:'second'}]}]},'assemble',1280,720,10,30);
 assert.equal(timelineFrame(c,3).blocks[0].label,'first');assert.equal(timelineFrame(c,5).blocks[0].label,'second');
});
test('terminal message and action states must appear on a sampled frame',()=>{
 const base={seed:1,fps:10,frames:20,messages:[],actions:[]};
 assert.throws(()=>compileConversation({...base,actions:[{id:'a',start:0,end:2,name:'Fail',status:'failed'}]}));
 assert.throws(()=>compileConversation({...base,messages:[{id:'m',role:'assistant',at:0,duration:2,text:'Complete response'}]}));
 const c=compileConversation({...base,actions:[{id:'a',start:0,end:1.9,name:'Fail',status:'failed'}],messages:[{id:'m',role:'assistant',at:0,duration:1.9,text:'Complete response'}]});
 assert.equal(conversationFrame(c,19).find(x=>x.key==='a').pairs[0].result.tool_status,'failed');assert.equal(conversationFrame(c,19).find(x=>x.key==='m').turn.content,'Complete response');
});
test('false-like singular revisions are invalid',()=>{
 const base={timelineDuration:5,tracks:[{id:'t',label:'T'}],clips:[{id:'a',track:'t',at:0,duration:1,label:'A',kind:'label'}],assemblySeconds:1,travelSeconds:.5};
 for(const revision of [false,0,''])assert.throws(()=>compileTimeline({...base,revision},'assemble',1280,720,30,150));
});
test('prompt and streaming reveal only complete Unicode code points',()=>{
 const text='🍀🔥🍎🍍🍏🍬🥑';const base={seed:7,fps:10,frames:30,messages:[{id:'m',role:'assistant',at:0,duration:2,text},{id:'u',role:'user',at:0,duration:2,text}],actions:[]};const c=compileConversation(base);
 for(let f=0;f<20;f++)for(const item of conversationFrame(c,f)){const content=item.turn.content;assert.equal(content.isWellFormed(),true,`frame ${f}, ${item.key}`);assert.ok(text.startsWith(content));}
});
test('waiting remains pending and is explicitly described',()=>{
 const c=compileConversation({seed:1,fps:10,frames:30,messages:[],actions:[{id:'w',start:0,end:1,name:'Build',status:'waiting'}]});const pair=conversationFrame(c,15)[0].pairs[0];assert.equal(pair.result,null);assert.equal(pair.call.tool_status,'in_progress');assert.match(pair.call.content,/waiting/i);
});
test('waiting detail remains visible in the pending action',()=>{
 const c=compileConversation({seed:1,fps:10,frames:30,messages:[],actions:[{id:'w',start:0,end:1,name:'Build',status:'waiting',result:'Need approval from the editor'}]});
 const before=conversationFrame(c,5)[0].pairs[0],after=conversationFrame(c,15)[0].pairs[0];assert.equal(before.call.content,'Build');assert.equal(after.result,null);assert.equal(after.call.tool_status,'in_progress');assert.match(after.call.content,/Need approval from the editor/);
});

test('running cues remain in progress rather than becoming results',()=>{
 const c=compileConversation({fps:10,frames:31,seed:1,messages:[],actions:[{id:'task',start:0,end:1,name:'Working',status:'running'}]});
 const item=conversationFrame(c,20)[0];
 assert.equal(item.pairs[0].result,null);
 assert.equal(item.pairs[0].call.content,'Working');
});
