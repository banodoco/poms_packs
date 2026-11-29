import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {classifyPreloadError} from './capture.mjs';
test('only a real preload timeout is classified for cover retry',()=>{const bad=new Error('predicate threw');assert.equal(classifyPreloadError(bad,10),bad);const timed=new Error('timed out');timed.name='TimeoutError';const result=classifyPreloadError(timed,10);assert.equal(result.code,'ASTRID_PRELOAD_TIMEOUT');assert.equal(result.message,'Preload readiness failed at source frame 10');assert.equal(result.cause,timed);});
