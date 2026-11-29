/** Compare the App's displayed action state to the exact scripted pair. */
export function assertDisplayedAction(item,text,frame){
 if(!item||item.kind!=='tool_group'||item.pairs?.length!==1)throw Error(`Invalid conversation action at output ${frame}`);
 const pair=item.pairs[0],id=item.key;
 if(!id||pair.call?.tool_call_id!==id||(pair.result&&pair.result.tool_call_id!==id))throw Error(`Conversation action identity mismatch at output ${frame}: ${id}`);
 const expected=pair.result===null?'in_progress':pair.result?.tool_status==='failed'?'failed':pair.result?.tool_status==='done'?'finished':null;
 if(!expected)throw Error(`Unsupported scripted conversation action ${id} at output ${frame}`);
 const state=/\b1 failed\b/.test(text)?'failed':/\b1 running\b/.test(text)?'in_progress':/Actions finished/.test(text)?'finished':null;
 if(!state)throw Error(`Unrecognized displayed action state at output ${frame}: ${text}`);
 if(state!==expected)throw Error(`Conversation action ${id} status mismatch at output ${frame}: expected ${expected}, observed ${state}`);
 return state;
}
