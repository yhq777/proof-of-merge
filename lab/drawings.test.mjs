import test from 'node:test';
import assert from 'node:assert/strict';
import {encode, decode, N, preset} from './drawings.mjs';
import {build, glb} from './solid.mjs';

test('a link restores both ordered drawings, including empty and full grids', () => {
  const full = preset('blank');
  for (const mask of full) mask.fill(1);
  for (const pair of [preset('blank'), full, preset('eclipse'), preset('gate')]) {
    const encoded = encode(pair);
    assert.match(encoded,/^[A-Za-z0-9_-]{192}$/);
    assert.deepEqual(decode(encoded),pair);
  }
  for (const code of ['','A'.repeat(191),'='.repeat(192),'A'.repeat(193),null]) {
    assert.equal(decode(code),null);
  }
});

test('both examples export until the center row is removed', () => {
  for (const name of ['gate','eclipse']) {
    const pair = preset(name);
    const model = build(...pair,N);
    assert.equal(model.components,1);
    assert.equal(model.lost,0);
    assert.ok(glb(model).length);
    pair[1].fill(0,12*N,13*N);
    const cut = build(...decode(encode(pair)),N);
    assert.deepEqual(cut.missingRows,[13]);
    assert.ok(cut.components > 1);
    assert.throws(()=>glb(cut));
    if (name==='eclipse') {
      assert.equal(cut.components,2);
      assert.equal(cut.lost,7);
      pair[1][12*N+11]=1;
      const floating=build(...pair,N);
      assert.equal(floating.lost,0);
      assert.equal(floating.components,3);
      pair[1][12*N+11]=0;
      pair[1][12*N+4]=1;
      const repaired=build(...pair,N);
      assert.equal(repaired.lost,0);
      assert.equal(repaired.components,1);
    }
  }
});
