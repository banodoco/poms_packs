/** Canonical resolved identity, geometry and media clock. Domain-specific
 * appearance belongs to renderer plans, not the object identity. */
import {type Bounds,inBounds,normalizedAnchor} from './primitives.ts';
export type ObjectState={id:string;kind:'image'|'video'|'label'|'text'|'container'|'shape';box:Bounds;asset?:string;binding?:string;sourceFrame:number;parent?:string;visible:boolean;representation:string;label?:string};
export type Snapshot={width:number;height:number;fps:number;frame:number;objects:ObjectState[]};
export function objectAt(s:Snapshot,id:string):ObjectState{
 const matches=s.objects.filter(o=>o.id===id);if(matches.length!==1)throw Error(`Missing or ambiguous object ${id}`);const o=matches[0];if(!o.visible||!inBounds(o.box,s.width,s.height))throw Error(`Object ${id} is not fully available`);return o;
}
export function objectAnchor(s:Snapshot,id:string,u=.5,v=.5){
 if(![u,v].every(Number.isFinite)||u<0||u>1||v<0||v>1)throw Error('Invalid object anchor');
 return normalizedAnchor(objectAt(s,id).box,s.width,s.height,u,v);
}
