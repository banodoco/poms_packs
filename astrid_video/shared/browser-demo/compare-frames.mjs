import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const [a,b,...extra]=process.argv.slice(2);
if(!a||!b||extra.length)throw Error('Usage: compare-frames.mjs FRAMES_A FRAMES_B');
const frames=async dir=>(await readdir(dir)).filter(name=>/^\d+\.(?:jpg|png)$/.test(name)).sort();
const [left,right]=await Promise.all([frames(a),frames(b)]);
if(!left.length||left.length!==right.length||left.some((name,i)=>name!==right[i]))throw Error('Frame inventories differ or are empty');
let different=0;
for(const name of left){
 const [x,y]=await Promise.all([readFile(join(a,name)),readFile(join(b,name))]);
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 if(digest(x)!==digest(y)){different++;console.log(`Different: ${name}`);}
}
console.log(`${left.length} frames compared; ${different} differing frames`);
if(different)process.exitCode=1;
