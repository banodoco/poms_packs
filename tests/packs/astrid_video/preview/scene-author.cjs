const fs=require('node:fs');const m=require('./shared/scene/model.js');const {replyGraph}=require('./extensions/scene-recipes.js');const r=JSON.parse(fs.readFileSync(0,'utf8'));
if(r.action==='snapshot')console.log(JSON.stringify(m.snapshot(r.source,r.width,r.height,r.fps,r.frames,r.frame)));
else if(r.action==='reply'){const g=replyGraph(r.params);console.log(JSON.stringify({graph:g,anchor:m.graphAnchor(g,g.frames-1,'icon',.5,.9)}));}
else if(r.action==='graph'){for(let f=0;f<r.graph.frames;f++)console.log(JSON.stringify(m.graphFrame(r.graph,f)));}
else if(r.action==='boundary')console.log(JSON.stringify(require('./shared/scene/boundary.js').compileBoundary(r.boundary)));
else if(r.action==='handoff'){const h=m.validateHandoff(r.handoff);for(let f=0;f<h.frames;f++)console.log(JSON.stringify(m.handoffFrame(h,f)));}
else throw Error('Unknown scene author action');
