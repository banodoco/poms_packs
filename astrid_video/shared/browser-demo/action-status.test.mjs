import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDisplayedAction} from './action-status.mjs';
const item=(id,status)=>({kind:'tool_group',key:id,pairs:[{call:{tool_call_id:id},result:status?{tool_call_id:id,tool_status:status}:null}]});
test('compares each displayed state to its paired scripted action',()=>{
 assert.equal(assertDisplayedAction(item('a',null),'[1 action]1 running',3),'in_progress');
 assert.equal(assertDisplayedAction(item('a','failed'),'[1 action]1 failed',4),'failed');
 assert.equal(assertDisplayedAction(item('b','done'),'[1 action]Actions finished',4),'finished');
 assert.throws(()=>assertDisplayedAction(item('a','failed'),'[1 action]Actions finished',4),/action a status mismatch at output 4: expected failed, observed finished/);
 assert.throws(()=>assertDisplayedAction(item('b','done'),'[1 action]1 failed',4),/expected finished, observed failed/);
 const wrong=item('a','failed');wrong.pairs[0].result.tool_call_id='b';assert.throws(()=>assertDisplayedAction(wrong,'[1 action]1 failed',4),/identity mismatch/);
 for(const bad of ['unknown','[1 action]1 failed Actions finished','[1 action]Actions finished 1 stopped','[2 actions]1 failed','[1 action]'])assert.throws(()=>assertDisplayedAction(item('a','failed'),bad,4),/Unrecognized displayed/);
});
