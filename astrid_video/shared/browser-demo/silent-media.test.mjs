import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mediaStreams,verifySilent} from './silent-media.mjs';
test('an AAC stream surviving in a capture copy is rejected',()=>{const root=mkdtempSync(join(tmpdir(),'astrid-audio-test-'));try{const path=join(root,'audio.mp4');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=64x64:r=24:d=0.2','-f','lavfi','-i','sine=duration=0.2','-shortest','-c:v','libx264','-c:a','aac',path]);assert(mediaStreams(path).some(s=>s.codec_type==='audio'));assert.throws(()=>verifySilent(path,1),/Audio stream survived/);}finally{rmSync(root,{recursive:true});}});
