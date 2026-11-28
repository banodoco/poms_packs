const {replyRevealRecipe,unifiedReplyRevealRecipe}=require('./extensions/reply-reveal.js');
let s='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>s+=c);process.stdin.on('end',()=>{const r=JSON.parse(s);console.log(JSON.stringify(r.mode==='unified'?unifiedReplyRevealRecipe(r):replyRevealRecipe(r)));});
