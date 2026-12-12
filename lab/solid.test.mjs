import test from 'node:test';
import assert from 'node:assert/strict';
import {build, glb} from './solid.mjs';

const ink = rows => Uint8Array.from(rows.replaceAll('/', ''), Number);

test('all six faces point outwards with CCW winding and unit normals', () => {
  const {positions: p, normals: n} = build(ink('1'), ink('1'), 1);
  assert.equal(p.length, 12 * 9);
  assert.equal(n.length, p.length);
  const directions = new Set();
  for (let i = 0; i < p.length; i += 9) {
    const normal = n.slice(i, i+3);
    directions.add(normal.join());
    assert.equal(Math.hypot(...normal), 1);
    const u = p.slice(i+3, i+6).map((v, j) => v - p[i+j]);
    const v = p.slice(i+6, i+9).map((v, j) => v - p[i+j]);
    for (let d = 0; d < 3; d++) {
      const a = (d+1)%3, b = (d+2)%3;
      assert.ok(u[a]*v[b] - u[b]*v[a] === 4*normal[d]);
      for (let j = i; j < i+9; j += 3) {
        assert.equal(n[j+d], normal[d]);
        if (normal[d]) assert.equal(p[j+d], normal[d]);
      }
    }
  }
  assert.equal(directions.size, 6);
});

test('two shared faces disappear and only face contacts join components', () => {
  const bar = build(ink('10/10'), ink('10/10'), 2);
  assert.equal(bar.components, 1);
  assert.equal(bar.voxels, 2);
  assert.equal(bar.positions.length, 10 * 18);
  for (const side of ['10/10', '10/01']) {
    const separate = build(ink('10/01'), ink(side), 2);
    assert.equal(separate.components, 2);
    assert.equal(separate.lost, 0);
    assert.throws(() => glb(separate));
  }
});

test('a row contributes every X × Z pair, or loses all ink on its occupied side', () => {
  const s = build(ink('0110/1001/0000/0000'), ink('1110/0000/0000/0100'), 4);
  assert.equal(s.voxels, 6);
  assert.equal(s.components, 1);
  assert.equal(s.positions.length, 2*(2*3+2+3)*18);
  assert.deepEqual(s.missingRows, [2,4]);
  assert.equal(s.lost, 3);
  assert.throws(() => glb(s));
  const empty = build(ink('0'), ink('0'), 1);
  assert.equal(empty.components, 0);
  assert.equal(empty.positions.length, 0);
  assert.deepEqual(empty.missingRows, []);
  assert.throws(() => glb(empty));
});

test('at both production and maximum sizes, a full grid emits just its shell', () => {
  for (const n of [24,32]) {
    const full = new Uint8Array(n*n).fill(1);
    const s = build(full, full, n);
    assert.equal(s.voxels, n**3);
    assert.equal(s.components, 1);
    assert.equal(s.positions.length, 6*n*n*18);
    assert.ok(s.positions.every(x => x >= -1 && x <= 1));
  }
});

test('GLB round trip preserves axes, tight bounds and both vertex arrays', () => {
  const s = build(ink('0010/0000/0000/0000'), ink('0100/0000/0000/0000'), 4);
  const bytes = glb(s);
  assert.ok(bytes instanceof Uint8Array);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const uint = at => view.getUint32(at, true);
  assert.deepEqual([uint(0), uint(4), uint(8)], [0x46546c67, 2, bytes.length]);
  assert.equal(uint(16), 0x4e4f534a);
  const end = 20 + uint(12);
  assert.equal(end % 4, 0);
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end)));
  assert.equal(uint(end+4), 0x004e4942);
  assert.equal(uint(end), bytes.length - end - 8);
  assert.equal(doc.buffers[0].byteLength, uint(end));
  const primitive = doc.meshes[0].primitives[0];
  assert.equal(primitive.mode, 4);
  assert.equal(primitive.indices, undefined);
  const pos = doc.accessors[primitive.attributes.POSITION];
  assert.deepEqual(pos.min, [0, 0.5, -0.5]);
  assert.deepEqual(pos.max, [0.5, 1, 0]);
  for (const [key, expected] of [['POSITION', s.positions], ['NORMAL', s.normals]]) {
    const a = doc.accessors[primitive.attributes[key]];
    const b = doc.bufferViews[a.bufferView];
    assert.equal(a.componentType, 5126);
    assert.equal(a.type, 'VEC3');
    assert.equal(a.count, expected.length/3);
    assert.equal(b.byteLength, expected.byteLength);
    const offset = end + 8 + b.byteOffset;
    const values = Float32Array.from({length: a.count*3}, (_, i) => view.getFloat32(offset+4*i, true));
    assert.deepEqual(values, expected);
  }
});

test('malformed and oversized grids are rejected before allocating the volume', () => {
  for (const n of [0, 1.5, 33]) assert.throws(() => build(ink('1'), ink('1'), n), RangeError);
  assert.throws(() => build(ink('1'), ink('1'), 2), TypeError);
  assert.throws(() => build(ink('1'), ink('2'), 1), TypeError);
});
