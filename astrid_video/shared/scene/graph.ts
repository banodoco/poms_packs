/** Hierarchy and relationship resolution for independently authored objects. */
import {type Bounds,inBounds,ease,interpolateBounds,relativeBounds} from './primitives.ts';
import {objectAnchor,type Snapshot,type ObjectState} from './objects.ts';
/** Nested local rectangles; independent visibility and content cues. All nodes
 * retain identity and may be used as anchors or relationship endpoints. */
export type Node={id:string;parent?:string;rect:Bounds;kind:'container'|'text'|'image'|'shape';text?:string;asset?:string;fill?:string;stroke?:string;font?:'sans'|'serif'|'mono';fontSize?:number;align?:'left'|'center'|'right';visibleAt?:number;hideAt?:number;opacity?:number;variants?:{at:number;text?:string;fill?:string;opacity?:number}[];poses?:{at:number;rect:Bounds;duration?:number}[]};
export type Link={id:string;from:string;to:string;visibleAt?:number;hideAt?:number;route?:'direct'|'below';color?:string;activeColor?:string;cycle?:{step:number;index:number;count:number;at:number}};
export type Graph={width:number;height:number;fps:number;frames:number;background:string;nodes:Node[];links?:Link[]};
function localRect(n:Node,t:number){
 let previous=n.rect,last=0;for(const p of n.poses??[]){if(!Number.isFinite(p.at)||p.at<=last||!inBounds(p.rect,1,1)||!Number.isFinite(p.duration??0)||(p.duration??0)<0||p.at-(p.duration??0)<last-1e-8)throw Error(`Invalid graph pose ${n.id}`);last=p.at;}
 for(const p of n.poses??[]){const start=p.at-(p.duration??0);if(t<start)return previous;if(t<p.at){const q=ease((t-start)/Math.max(1e-9,p.at-start));return interpolateBounds(previous,p.rect,q);}previous=p.rect;}return previous;
}
export function graphFrame(g:Graph,frame:number){
 if(!Number.isInteger(frame)||frame<0||frame>=g.frames||!Number.isInteger(g.fps)||g.fps<1||g.width<=0||g.height<=0)throw Error('Invalid graph frame');const t=frame/g.fps,by=new Map(g.nodes.map(n=>[n.id,n]));if(by.size!==g.nodes.length)throw Error('Duplicate graph node');
 const memo=new Map<string,Node&{box:Bounds;visible:boolean}>(),visiting=new Set<string>();
 const resolve=(id:string):Node&{box:Bounds;visible:boolean}=>{const cached=memo.get(id);if(cached)return cached;const n=by.get(id);if(!n||visiting.has(id))throw Error(`Unknown/cyclic parent ${id}`);visiting.add(id);const parent=n.parent?resolve(n.parent):undefined;if(parent&&parent.kind!=='container')throw Error('Parent must be container');const p=parent?.box??{x:0,y:0,width:g.width,height:g.height};if(!inBounds(n.rect,1,1))throw Error(`Invalid local box ${id}`);const q=localRect(n,t),box=relativeBounds(p,q);const visible=(!parent||parent.visible)&&t+1e-8>=(n.visibleAt??0)&&t<(n.hideAt??Infinity);const variants=n.variants?.filter(v=>v.at<=t+1e-8)??[];const variant=variants[variants.length-1];const out={...n,...variant,box,visible};visiting.delete(id);memo.set(id,out);return out;};
 const nodes=g.nodes.map(n=>resolve(n.id));const order=(n:Node):number=>n.parent?1+order(by.get(n.parent)!):0;nodes.sort((a,b)=>order(a)-order(b));
 const links=(g.links??[]).map(l=>{const a=resolve(l.from),b=resolve(l.to),visible=a.visible&&b.visible&&t>=(l.visibleAt??0)&&t<(l.hideAt??Infinity);const ac={x:a.box.x+a.box.width/2,y:a.box.y+a.box.height/2},bc={x:b.box.x+b.box.width/2,y:b.box.y+b.box.height/2};const forward=bc.x>=ac.x;const y=Math.max(a.box.y+a.box.height,b.box.y+b.box.height)+g.height*.025;const points=l.route==='below'?[{x:ac.x,y:a.box.y+a.box.height},{x:ac.x,y},{x:bc.x,y},{x:bc.x,y:b.box.y+b.box.height}]:[{x:forward?a.box.x+a.box.width:a.box.x,y:ac.y},{x:forward?b.box.x:b.box.x+b.box.width,y:bc.y}];const c=l.cycle;if(c&&(!Number.isInteger(c.count)||c.count<1||c.index<0||c.index>=c.count||c.step<=0))throw Error('Invalid cycle');const active=c?Math.floor(Math.max(0,t-c.at)/c.step)%c.count===c.index:false;return {...l,points,visible,color:active?(l.activeColor??'#ED6B23'):(l.color??'#D5D0C5')};});
 const visible=nodes.filter(n=>n.visible);return {frame,nodes:visible,links:links.filter(l=>l.visible),objects:visible.map(n=>({id:n.id,kind:n.kind,box:n.box,asset:n.asset,sourceFrame:0,parent:n.parent,visible:true,representation:'graph-node',label:n.text} satisfies ObjectState))};
}
export function graphSnapshot(g:Graph,frame:number,bindings:Record<string,string>={}):Snapshot{
 return {width:g.width,height:g.height,fps:g.fps,frame,objects:graphFrame(g,frame).objects.map(n=>({...n,binding:n.asset?bindings[n.asset]:undefined}))};
}
export function graphAnchor(g:Graph,frame:number,id:string,u=.5,v=.5){return objectAnchor(graphSnapshot(g,frame),id,u,v);}
