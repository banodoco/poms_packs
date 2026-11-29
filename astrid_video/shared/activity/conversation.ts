import {pacedLength} from './model.ts';

export type ConversationMessage={id:string;role:'user'|'assistant';at:number;duration:number;text:string};
export type ConversationAction={id:string;start:number;end:number;name:string;status:'done'|'failed'|'running'|'waiting';result?:string};
export type ConversationSpec={messages:ConversationMessage[];actions:ConversationAction[];seed:number;fps:number;frames:number};
type Turn={role:'user'|'assistant'|'tool_call'|'tool_result';content:string;timestamp:string;tool_name?:string;tool_call_id?:string;tool_status?:string};
export type ConversationItem={kind:'message';key:string;turn:Turn}|{kind:'tool_group';key:string;pairs:{call:Turn;result:Turn|null}[]};
const keys=(v:object,allowed:string[])=>{if(Object.keys(v).some(k=>!allowed.includes(k)))throw Error('Unknown conversation key');};
export function compileConversation(spec:ConversationSpec){
 keys(spec,['messages','actions','seed','fps','frames']);
 if(!Number.isInteger(spec.seed)||!Number.isFinite(spec.fps)||spec.fps<=0||!Number.isInteger(spec.frames)||spec.frames<1||!Array.isArray(spec.messages)||!Array.isArray(spec.actions))throw Error('Invalid conversation');
 const end=(spec.frames-1)/spec.fps,ids=new Set<string>();
 const check=(id:string,start:number,finish:number)=>{if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(id)||ids.has(id))throw Error('Invalid or duplicate conversation id');ids.add(id);if(!Number.isFinite(start)||!Number.isFinite(finish)||start<0||start>(spec.frames-1)/spec.fps||finish<=start||finish>end+1e-9)throw Error('Invalid conversation timing');};
 for(const m of spec.messages){keys(m,['id','role','at','duration','text']);check(m.id,m.at,m.at+m.duration);if(!['user','assistant'].includes(m.role)||typeof m.text!=='string'||!m.text.trim())throw Error('Invalid message');}
 for(const a of spec.actions){keys(a,['id','start','end','name','status','result']);check(a.id,a.start,a.end);if(!['done','failed','running','waiting'].includes(a.status)||typeof a.name!=='string'||!a.name.trim()||(a.result!==undefined&&typeof a.result!=='string'))throw Error('Invalid action');}
 return {...spec,messages:spec.messages.map(m=>({...m})),actions:spec.actions.map(a=>({...a}))};
}
// Streaming emits deterministic bursts; prompt typing remains character paced.
function streamedLength(text:string,elapsed:number,duration:number,seed:number,id:string){
 const chars=Array.from(text),available=Array.from(text.slice(0,pacedLength(text,elapsed,duration,seed,id))).length;let state=seed>>>0;
 for(const ch of id)state=(Math.imul(state^ch.charCodeAt(0),16777619))>>>0;
 let end=0,last=0;while(end<chars.length){state=(Math.imul(state,1664525)+1013904223)>>>0;end=Math.min(chars.length,end+2+state%5);if(end>available)break;last=end;}return chars.slice(0,last).join('').length;
}
const timestamp=(seconds:number)=>new Date(Math.round(seconds*1000)).toISOString();
export function conversationFrame(c:ReturnType<typeof compileConversation>,frame:number):ConversationItem[]{
 if(!Number.isInteger(frame)||frame<0||frame>=c.frames)throw Error('Frame outside conversation');const t=frame/c.fps;
 const entries:{at:number;id:string;item:ConversationItem}[]=[];
 for(const m of c.messages)if(t>=m.at){const length=t+1e-9>=m.at+m.duration?m.text.length:(m.role==='assistant'?streamedLength: pacedLength)(m.text,t-m.at,m.duration,c.seed,m.id);entries.push({at:m.at,id:m.id,item:{kind:'message',key:m.id,turn:{role:m.role,content:m.text.slice(0,length),timestamp:timestamp(m.at)}}});}
 for(const a of c.actions)if(t>=a.start){const waiting=a.status==='waiting'&&t+1e-9>=a.end;const running=a.status==='running';const call:Turn={role:'tool_call',content:waiting?`Waiting: ${a.name}${a.result?`\n${a.result}`:''}`:a.name,timestamp:timestamp(a.start),tool_name:a.name,tool_call_id:a.id,...(waiting?{tool_status:'in_progress'}:{})};const result:Turn|null=t+1e-9>=a.end&&!waiting&&!running?{role:'tool_result',content:a.result??'',timestamp:timestamp(a.end),tool_name:a.name,tool_call_id:a.id,tool_status:a.status}:null;entries.push({at:a.start,id:a.id,item:{kind:'tool_group',key:a.id,pairs:[{call,result}]}});}
 return entries.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id)).map(e=>e.item);
}
