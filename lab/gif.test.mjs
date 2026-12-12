import test from 'node:test';
import assert from 'node:assert/strict';
import {createGif} from './gif.mjs';

// Independent decoder for the opaque, non-interlaced GIF subset emitted here.
function decodeLzw(bytes, minimum, size) {
  const clear = 1 << minimum;
  const dictionary = Array.from({length: clear}, (_, i) => [i]);
  const output = new Uint8Array(size);
  let pos = 0, bit = 0, resets = 0, width = minimum + 1, previous;
  for (;;) {
    if (bit + width > bytes.length * 8) throw Error('Missing end code');
    let code = 0;
    for (let j = 0; j < width; j++, bit++) code |= ((bytes[bit >> 3] >> (bit & 7)) & 1) << j;
    if (code === clear) {
      resets++;
      dictionary.length = clear + 2;
      previous = null;
      width = minimum + 1;
      continue;
    }
    if (code === clear + 1) break;
    const entry = code === dictionary.length ? [...previous, previous[0]] : dictionary[code];
    output.set(entry, pos);
    pos += entry.length;
    if (previous && dictionary.length < 4096) {
      dictionary.push([...previous, entry[0]]);
      if (dictionary.length === 2**width && width < 12) width++;
    }
    previous = entry;
  }
  assert.equal(pos, size);
  return {output, resets};
}

function read(bytes) {
  let p = 0;
  const byte = () => bytes[p++];
  const word = () => byte() + 256*byte();
  const take = length => bytes.subarray(p, p += length);
  const text = length => new TextDecoder().decode(take(length));
  assert.equal(text(6), 'GIF89a');
  const width = word(), height = word(), packed = byte();
  const canvas = new Uint32Array(width*height);
  const table = flags => take(6 << (flags & 7));
  take(2);
  const global = table(packed);
  assert.deepEqual([...take(3)], [33,255,11]);
  assert.equal(text(11), 'NETSCAPE2.0');
  assert.deepEqual([...take(5)], [3,1,0,0,0]);
  const frames = [];
  while (bytes[p] === 33) {
    assert.deepEqual([...take(4)], [33,249,4,4]); // Keep pixels, no transparency.
    const delay = word();
    assert.deepEqual([...take(3)], [0,0,44]);
    const x = word(), y = word(), w = word(), h = word(), flags = byte();
    assert.ok(w && h && x+w <= width && y+h <= height);
    const palette = flags & 128 ? table(flags) : global;
    const minimum = byte(), codes = [];
    for (let n = byte(); n; n = byte()) codes.push(...take(n));
    const {output, resets} = decodeLzw(codes, minimum, w*h);
    for (let i = 0; i < output.length; i++) {
      const j = output[i]*3, at = (y + Math.floor(i/w))*width + x + i%w;
      canvas[at] = (palette[j] << 16) | (palette[j+1] << 8) | palette[j+2];
    }
    frames.push({delay, resets, rect: [x,y,w,h], rgb: canvas.slice()});
  }
  assert.equal(byte(), 59);
  assert.equal(p, bytes.length);
  return frames;
}

function rgba(colors) {
  const data = new Uint8ClampedArray(colors.length*4);
  colors.forEach((c,i) => data.set([c>>>16, (c>>>8)&255, c&255, 255], i*4));
  return data;
}

test('indefinite loop, local palettes, dirty rectangles and repeated frames', () => {
  const gif = createGif(5,4);
  const paper = 0xfaf9f5, ink = 0x212321, blue = 0x2147d3;
  const pixels = rgba(Array(20).fill(paper));
  gif.addFrame(pixels, 7);
  pixels.set(rgba([ink]), 6*4);
  pixels.set(rgba([blue]), 13*4);
  gif.addFrame(new Uint8Array(pixels.buffer), 11);
  gif.addFrame(pixels, 65535);
  const frames = read(gif.finish());
  assert.deepEqual(frames.map(f => f.rect), [[0,0,5,4], [1,1,3,2], [0,0,1,1]]);
  assert.deepEqual(frames.map(f => f.delay), [7,11,65535]);
  assert.ok(frames[0].rgb.every(c => c === paper));
  assert.ok(frames[1].rgb.every((c,i) => c === (i===6 ? ink : i===13 ? blue : paper)));
  assert.deepEqual(frames[1].rgb, frames[2].rgb);
});

test('lossless LZW across all code widths, including full dictionary clears', () => {
  let seed = 42;
  for (const levels of [2,4,8,16,32,64,128,256]) {
    const gif = createGif(251,83);
    const colors = Uint32Array.from({length: 251*83}, () => {
      seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
      return (seed>>>24)%levels * 0x010101;
    });
    gif.addFrame(rgba(colors), 5);
    const [frame] = read(gif.finish());
    assert.deepEqual(frame.rgb, colors);
    if (levels === 256) assert.ok(frame.resets > 2);
  }
});

test('warm gradients quantize without sacrificing flat paper or text colors', () => {
  const colors = Uint32Array.from({length: 80*80}, (_, i) =>
    ((120+i%80)<<16) | ((40+Math.floor(i/80))<<8) | (12+i%24));
  const fixed = [0xfaf9f5,0x2147d3,0x212321,0xfffefa,0xffffff];
  colors.set(fixed,1);
  const gif = createGif(80,80);
  gif.addFrame(rgba(colors), 4);
  gif.addFrame(rgba(colors), 4);
  const [frame, repeat] = read(gif.finish());
  assert.equal(repeat.rgb[0], frame.rgb[0]);
  assert.deepEqual([...frame.rgb.slice(1,6)], fixed);
  let error = 0;
  for (let i = 0; i < colors.length; i++) {
    for (const shift of [0,8,16]) error += Math.abs(((colors[i]>>shift)&255)-((frame.rgb[i]>>shift)&255));
  }
  assert.ok(error / (colors.length*3) < 3);
});

test('invalid dimensions, timing, incomplete frames and encoder lifecycle', () => {
  assert.throws(() => createGif(0,1), RangeError);
  assert.throws(() => createGif(1,65536), RangeError);
  const gif = createGif(1,1), frame = rgba([0x123456]);
  assert.throws(() => gif.finish());
  assert.throws(() => gif.addFrame(frame, -1), RangeError);
  assert.throws(() => gif.addFrame(new Uint8Array(3), 2), TypeError);
  gif.addFrame(frame, 1);
  assert.equal(read(gif.finish())[0].rgb[0], 0x123456);
  assert.equal(gif.finish(), gif.finish());
  assert.throws(() => gif.addFrame(frame, 2));
});
