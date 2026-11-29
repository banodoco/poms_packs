import {pacedLength} from './model.ts';

export type ConversationMessage={id:string;role:'user'|'assistant';at:number;duration:number;text:string};
export type ConversationAction={id:string;start:number;end:number;name:string;status:'done'|'failed'|'waiting';result?:string};
export type ConversationSpec={messages:ConversationMessage[];actions:ConversationAction[];seed:number;fps:number;frames:number};
type Turn={role:'user'|'assistant'|'tool_call'|'tool_result';content:string;timestamp:string;tool_name?:string;tool_call_id?:string;tool_status?:string};
export type ConversationItem={kind:'message';key:string;turn:Turn}|{kind:'tool_group';key:string;pairs:{call:Turn;result:Turn|null}[]};
const keys=(v:object,allowed:string[])=>{if(Object.keys(v).some(k=>!allowed.includes(k)))throw Error('Unknown conversation key');};
export function compileConversation(spec:ConversationSpec){
 keys(spec,['messages','actions','seed','fps','frames']);
 if(!Number.isInteger(spec.seed)||!Number.isFinite(spec.fps)||spec.fps<=0||!Number.isInteger(spec.frames)||spec.frames<1||!Array.isArray(spec.messages)||!Array.isArray(spec.actions))throw Error('Invalid conversation');
 const end=spec.frames/spec.fps,ids=new Set<string>();
 const check=(id:string,start:number,finish:number)=>{if(!/^[A-Za-z0-9_-]{1,64}$/.test(id)||ids.has(id))throw Error('Invalid or duplicate conversation id');ids.add(id);if(!Number.isFinite(start)||!Number.isFinite(finish)||start<0||finish<=start||finish>end)throw Error('Invalid conversation timing');};
 for(const m of spec.messages){keys(m,['id','role','at','duration','text']);check(m.id,m.at,m.at+m.duration);if(!['user','assistant'].includes(m.role)||typeof m.text!=='string'||!m.text.trim())throw Error('Invalid message');}
 for(const a of spec.actions){keys(a,['id','start','end','name','status','result']);check(a.id,a.start,a.end);if(!['done','failed','waiting'].includes(a.status)||typeof a.name!=='string'||!a.name.trim()||(a.result!==undefined&&typeof a.result!=='string'))throw Error('Invalid action');}
 return {...spec,messages:spec.messages.map(m=>({...m})),actions:spec.actions.map(a=>({...a}))};
}
export function conversationFrame(c:ReturnType<typeof compileConversation>,frame:number):ConversationItem[]{
 if(!Number.isInteger(frame)||frame<0||frame>=c.frames)throw Error('Frame outside conversation');const t=frame/c.fps;
 const entries:{at:number;id:string;item:ConversationItem}[]=[];
 for(const m of c.messages)if(t>=m.at){const length=t>=m.at+m.duration?m.text.length:pacedLength(m.text,t-m.at,m.duration,c.seed,m.id);entries.push({at:m.at,id:m.id,item:{kind:'message',key:m.id,turn:{role:m.role,content:m.text.slice(0,length),timestamp:String(m.at)}}});}
 for(const a of c.actions)if(t>=a.start){const call:Turn={role:'tool_call',content:a.name,timestamp:String(a.start),tool_name:a.name,tool_call_id:a.id};const result:Turn|null=t>=a.end?{role:'tool_result',content:a.result??'',timestamp:String(a.end),tool_name:a.name,tool_call_id:a.id,tool_status:a.status}:null;entries.push({at:a.start,id:a.id,item:{kind:'tool_group',key:a.id,pairs:[{call,result}]}});}
 return entries.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id)).map(e=>e.item);
}
