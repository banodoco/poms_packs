/** Shared geometry and timing. Domain compilers choose destinations; they do
 * not implement their own interpolation. No renderer or domain imports here. */
export type Bounds={x:number;y:number;width:number;height:number};
export type Point={x:number;y:number};
export const clamp01=(v:number)=>Math.max(0,Math.min(1,v));
export const ease=(v:number)=>{const p=clamp01(v);return p*p*(3-2*p);};
export const settleEase=(v:number)=>{const p=clamp01(v);return 1-Math.pow(1-p*p,3);};
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
export function interpolateBounds(a:Bounds,b:Bounds,t:number,round=false):Bounds{
 const r={x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),width:mix(a.width,b.width,t),height:mix(a.height,b.height,t)};
 return round?{x:Math.round(r.x),y:Math.round(r.y),width:Math.max(1,Math.round(r.width)),height:Math.max(1,Math.round(r.height))}:r;
}
export const arrival=(frame:number,start:number,end:number)=>ease((frame-start)/(end-start));
export const relativeBounds=(p:Bounds,q:Bounds):Bounds=>({x:p.x+q.x*p.width,y:p.y+q.y*p.height,width:q.width*p.width,height:q.height*p.height});
export const normalizedAnchor=(b:Bounds,w:number,h:number,u=.5,v=.5):Point=>({x:(b.x+b.width*u)/w,y:(b.y+b.height*v)/h});
export const inBounds=(b:Bounds,w:number,h:number)=>[b.x,b.y,b.width,b.height].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.width>0&&b.height>0&&b.x+b.width<=w+1e-7&&b.y+b.height<=h+1e-7;
