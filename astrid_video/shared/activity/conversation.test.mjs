import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileConversation,conversationFrame} from './conversation.ts';
import {compileActivity,activityFrame} from './model.ts';
import {compileTimeline,timelineFrame} from '../timeline/model.ts';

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
