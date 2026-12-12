import test from 'node:test';
import assert from 'node:assert/strict';
import {N, preset, encode, decode} from './drawings.mjs';
import {makePuzzle, solve, solved} from './puzzle.mjs';
import {build} from './solid.mjs';

for (const [name,count] of [['eclipse',10],['gate',6],['monogram',18]]) {
  test(name+': every proposed move agrees with rebuilding the actual mesh', () => {
    const pair=preset(name), before=encode(pair), generated=makePuzzle(pair);
    const p=solve(decode(encode(generated.grids)));
    assert.deepEqual(p,generated);
    assert.equal(encode(pair),before);
    assert.equal(p.columns.length,count);
    assert.equal(solved(p.grids,p),false);
    for (let x=0;x<N;x++) {
      const trial=p.grids.map(a=>a.slice());
      trial[1][p.row*N+x]=1;
      const model=build(...trial,N);
      assert.equal(model.lost,0);
      assert.equal(solved(trial,p),model.components===1);
      trial[0][0]^=1;
      assert.equal(solved(trial,p),false);
    }
  });
}

test('an isolated drawing, a shifted bridge and a multi-row gap are rejected', () => {
  const tiny=preset('blank');
  assert.equal(makePuzzle(tiny),null);
  for (const mask of tiny) mask[N]=1;
  assert.equal(makePuzzle(tiny),null);
  const gap=preset('gate');
  gap[1].fill(0,12*N,14*N);
  assert.equal(solve(gap),null);
  const z=preset('blank');
  z[0][N]=z[0][2*N]=z[0][3*N]=1;
  z[1][N]=z[1][3*N+1]=1;
  assert.equal(solve(z),null);
  assert.equal(solve([z[1],z[0]]),null);
});
