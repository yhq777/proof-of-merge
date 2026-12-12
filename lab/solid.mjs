// Outward normal followed by four CCW corners, ordered +X, -X, +Y, -Y, +Z, -Z.
const faces = [
  [[ 1, 0, 0], [1,0,0], [1,1,0], [1,1,1], [1,0,1]],
  [[-1, 0, 0], [0,0,0], [0,0,1], [0,1,1], [0,1,0]],
  [[ 0, 1, 0], [0,1,0], [0,1,1], [1,1,1], [1,1,0]],
  [[ 0,-1, 0], [0,0,0], [1,0,0], [1,0,1], [0,0,1]],
  [[ 0, 0, 1], [0,0,1], [1,0,1], [1,1,1], [0,1,1]],
  [[ 0, 0,-1], [0,0,0], [0,1,0], [1,1,0], [1,0,0]],
];
const corners = [1, 2, 3, 1, 3, 4];

function volume(front, side, n) {
  if (!Number.isInteger(n) || n < 1 || n > 32) throw new RangeError('Grid size must be 1–32.');
  for (const mask of [front, side]) {
    if (!(mask instanceof Uint8Array) || mask.length !== n*n || mask.some(x => x > 1)) {
      throw new TypeError('Expected two binary Uint8Array grids of size n × n.');
    }
  }

  // Pad all six sides with air. Each occupied cell has six valid neighbor indices.
  const stride = n + 2, plane = stride * stride;
  const cells = new Uint8Array(stride * plane);
  const steps = [1, -1, stride, -stride, plane, -plane];
  const missingRows = [];
  let voxels = 0, lost = 0;
  for (let row = 0; row < n; row++) {
    const start = row * n, y = n - row;
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      a += front[start + i];
      b += side[start + i];
    }
    if (a && b) {
      voxels += a * b;
      const ink = front.subarray(start, start + n);
      for (let z = 0; z < n; z++) {
        if (!side[start + z]) continue;
        cells.set(ink, (z + 1) * plane + y * stride + 1);
      }
    } else if (a || b) {
      missingRows.push(row + 1);
      lost += a + b;
    }
  }

  // Flood through shared faces only. Count exposed quads to allocate exactly once.
  // At most 34³ padded cells, so all offsets fit in 16 bits.
  const queue = new Uint16Array(voxels);
  let components = 0, quads = 0, head = 0, tail = 0;
  for (let seed = 0; seed < cells.length; seed++) {
    if (cells[seed] !== 1) continue;
    components++;
    cells[seed] = 2;
    queue[tail++] = seed;
    while (head < tail) {
      const p = queue[head++];
      for (const step of steps) {
        const q = p + step;
        if (!cells[q]) quads++;
        else if (cells[q] === 1) {
          cells[q] = 2;
          queue[tail++] = q;
        }
      }
    }
  }

  return {cells, queue, quads, stride, steps, plane, components, voxels, missingRows, lost};
}

// Puzzle solving only needs the flood fill. Avoid allocating a mesh for each attempt.
export function inspect(front, side, n) {
  const {components, voxels, missingRows, lost} = volume(front, side, n);
  return {components, voxels, missingRows, lost};
}

export function build(front, side, n) {
  const {cells, queue, quads, stride, steps, plane, components, voxels, missingRows, lost} =
    volume(front, side, n);
  const positions = new Float32Array(quads * 18);
  const normals = new Float32Array(positions.length);
  const grid = Float32Array.from({length: n + 1}, (_, i) => 2 * i / n - 1);
  let out = 0;
  for (const p of queue) {
    const x = p % stride - 1;
    const y = Math.floor(p / stride) % stride - 1;
    const z = Math.floor(p / plane) - 1;
    for (let f = 0; f < faces.length; f++) {
      if (cells[p + steps[f]]) continue;
      const face = faces[f];
      for (const k of corners) {
        const v = face[k];
        positions[out] = grid[x + v[0]];
        positions[out + 1] = grid[y + v[1]];
        positions[out + 2] = grid[z + v[2]];
        normals[out] = face[0][0];
        normals[out + 1] = face[0][1];
        normals[out + 2] = face[0][2];
        out += 3;
      }
    }
  }
  return {positions, normals, components, voxels, missingRows, lost};
}

export function glb(solid) {
  const {positions, normals, components, voxels, missingRows, lost} = solid;
  if (!voxels || components !== 1 || lost || missingRows.length) {
    throw new Error('Export requires one connected solid with no missing pixels.');
  }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis], positions[i]);
    max[axis] = Math.max(max[axis], positions[i]);
  }

  const size = positions.byteLength;
  const attributes = {POSITION: 0, NORMAL: 1};
  const pbrMetallicRoughness = {
    baseColorFactor: [0.91, 0.27, 0.055, 1], metallicFactor: 0.24, roughnessFactor: 0.48,
  };
  const doc = {
    asset: {version: '2.0', generator: 'Shape Lab'},
    scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0}],
    meshes: [{primitives: [{attributes, material: 0, mode: 4}]}],
    materials: [{name: 'Ochre', pbrMetallicRoughness}],
    buffers: [{byteLength: size * 2}],
    bufferViews: [0, size].map(byteOffset => ({buffer: 0, byteOffset, byteLength: size, target: 34962})),
    accessors: [0, 1].map(bufferView => ({
      bufferView, componentType: 5126, count: positions.length / 3, type: 'VEC3',
      ...(bufferView === 0 ? {min, max} : {}),
    })),
  };

  const json = new TextEncoder().encode(JSON.stringify(doc));
  const padded = (json.length + 3) & ~3;
  const bytes = new Uint8Array(28 + padded + size * 2);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  function uint(value) {
    view.setUint32(offset, value, true);
    offset += 4;
  }
  uint(0x46546c67); // glTF
  uint(2);
  uint(bytes.length);
  uint(padded);
  uint(0x4e4f534a); // JSON
  bytes.set(json, offset);
  bytes.fill(0x20, offset + json.length, offset + padded);
  offset += padded;
  uint(size * 2);
  uint(0x004e4942); // BIN
  for (const array of [positions, normals]) {
    for (let i = 0; i < array.length; i++, offset += 4) view.setFloat32(offset, array[i], true);
  }
  return bytes;
}
