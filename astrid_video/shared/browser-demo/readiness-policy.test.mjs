import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {unsupportedStandaloneAnimation,unsupportedNestedMediaEffect} from './readiness-policy.mjs';
test('host readiness limits identify every unsupported wrapper and nested media effect',()=>{
 for(const id of ['slide-up','fade','fade-up','scale-in','slide-left','type-on'])assert.equal(unsupportedStandaloneAnimation(id),true,id);
 for(const id of ['frame-overlay','end-spanning-layer'])assert.equal(unsupportedNestedMediaEffect(id),true,id);
 assert.equal(unsupportedStandaloneAnimation('ken-burns'),false);assert.equal(unsupportedNestedMediaEffect('audio-reactive-colour'),false);
});
