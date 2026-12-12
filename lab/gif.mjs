// Opaque GIF89a. Each frame is encoded immediately, retaining just the last RGB
// canvas for dirty rectangles. Alpha is ignored: composite onto paper beforehand.
const paper = new Set([0xfaf9f5, 0xfffefa, 0xffffff, 0x2147d3, 0x212321]);

// Split the color box with the most squared error at its weighted channel mean.
// Protect the flat paper and type colors from getting averaged into edge colors.
function reducePalette(colors, palette) {
  const boxes = [];
  function box(points) {
    let weight = 0, r = 0, g = 0, b = 0, rr = 0, gg = 0, bb = 0;
    for (const p of points) {
      const w = p.count;
      weight += w;
      r += w*p.r; g += w*p.g; b += w*p.b;
      rr += w*p.r*p.r; gg += w*p.g*p.g; bb += w*p.b*p.b;
    }
    r /= weight; g /= weight; b /= weight;
    rr -= weight*r*r; gg -= weight*g*g; bb -= weight*b*b;
    const axis = rr >= gg && rr >= bb ? 'r' : gg >= bb ? 'g' : 'b';
    boxes.push({points, r, g, b, axis, error: points.length > 1 ? rr+gg+bb : 0});
  }
  const free = [];
  for (const p of colors) {
    if (p.fixed) box([p]);
    else free.push(p);
  }
  box(free);
  while (boxes.length < 256) {
    let at = 0;
    for (let i = 1; i < boxes.length; i++) if (boxes[i].error > boxes[at].error) at = i;
    const cut = boxes[at];
    if (cut.error <= 0) break;
    boxes[at] = boxes[boxes.length-1];
    boxes.pop();
    const low = [], high = [];
    for (const p of cut.points) (p[cut.axis] < cut[cut.axis] ? low : high).push(p);
    box(low);
    box(high);
  }
  for (const [i, group] of boxes.entries()) {
    palette.set([Math.round(group.r), Math.round(group.g), Math.round(group.b)], i*3);
    for (const p of group.points) p.index = i;
  }
}

function indexFrame(pixels, coarse = false) {
  const byColor = new Map(), colors = [];
  const ids = new Uint16Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    const rgb = pixels[i];
    // Cap the histogram for noisy frames, keeping exact small palettes lossless.
    const key = coarse && !paper.has(rgb) ? rgb & 0xf8f8f8 : rgb;
    let p = byColor.get(key);
    if (!p) {
      if (!coarse && colors.length === 256) return indexFrame(pixels, true);
      p = {r: 0, g: 0, b: 0, count: 0, index: colors.length, fixed: paper.has(rgb)};
      colors.push(p);
      byColor.set(key, p);
    }
    p.r += rgb >>> 16;
    p.g += (rgb >>> 8) & 255;
    p.b += rgb & 255;
    p.count++;
    ids[i] = p.index;
  }
  const bits = Math.max(1, Math.min(8, Math.ceil(Math.log2(colors.length))));
  const palette = new Uint8Array(3 << bits);
  for (const p of colors) {
    p.r /= p.count; p.g /= p.count; p.b /= p.count;
    if (colors.length <= 256) palette.set([Math.round(p.r), Math.round(p.g), Math.round(p.b)], p.index*3);
  }
  if (colors.length > 256) reducePalette(colors, palette);
  const data = new Uint8Array(ids.length);
  for (let i = 0; i < ids.length; i++) data[i] = colors[ids[i]].index;
  return {data, palette, bits};
}

function lzw(data, minimum) {
  const clear = 1 << minimum, end = clear + 1;
  let width = minimum + 1, next = end + 1, bits = 0, pending = 0;
  // Hash entries pack a 20-bit (prefix, byte) key and a nonzero 12-bit code.
  const table = new Uint32Array(8192);
  const bytes = new Uint8Array(data.length*2 + 16);
  let offset = 0;
  function emit(code) {
    pending |= code << bits;
    bits += width;
    while (bits >= 8) {
      bytes[offset++] = pending & 255;
      bits -= 8;
      pending >>>= 8;
    }
  }
  function flush(prefix) {
    emit(prefix);
    // The decoder learns each entry one code later, including before EOI.
    if (width < 12 && next === 1 << width) width++;
  }
  emit(clear);
  let prefix = data[0];
  for (let i = 1; i < data.length; i++) {
    const key = (prefix << 8) | data[i];
    let slot = Math.imul(key, 0x9e3779b1) >>> 19;
    while (table[slot] && table[slot] >>> 12 !== key) slot = (slot + 1) & 8191;
    if (table[slot]) {
      prefix = table[slot] & 4095;
      continue;
    }
    flush(prefix);
    if (next < 4096) table[slot] = (key << 12) | next++;
    else {
      emit(clear);
      table.fill(0);
      width = minimum + 1;
      next = end + 1;
    }
    prefix = data[i];
  }
  flush(prefix);
  emit(end);
  if (bits) bytes[offset++] = pending;

  // GIF image data consists of length-prefixed sub-blocks plus a terminator.
  const blocks = new Uint8Array(offset + Math.ceil(offset/255) + 2);
  blocks[0] = minimum;
  for (let start = 0, out = 1; start < offset; start += 255) {
    const chunk = bytes.subarray(start, Math.min(start+255, offset));
    blocks[out++] = chunk.length;
    blocks.set(chunk, out);
    out += chunk.length;
  }
  return blocks;
}

const word = n => [n & 255, n >>> 8];
const valid = n => Number.isInteger(n) && n >= 0 && n <= 65535;

export function createGif(width, height) {
  if (!valid(width) || !valid(height) || !width || !height) throw new RangeError('Invalid GIF dimensions.');
  const parts = [];
  let previous, result, origin;
  function addFrame(rgba, delayCs) {
    if (result) throw new Error('GIF already finished.');
    if (!valid(delayCs)) throw new RangeError('Delay must be 0–65535 centiseconds.');
    if (!(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray) || rgba.length !== 4*width*height) {
      throw new TypeError('Expected one complete RGBA byte array.');
    }
    const first = !previous;
    if (first) previous = new Uint32Array(width*height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        const k = i*4, rgb = (rgba[k] << 16) | (rgba[k+1] << 8) | rgba[k+2];
        if (!first && previous[i] === rgb) continue;
        previous[i] = rgb;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
    // Repeat a single *decoded* pixel for a held pose. Using the raw input
    // could change that pixel when the preceding frame was quantized.
    let pixels;
    if (right < 0) {
      left = right = top = bottom = 0;
      pixels = Uint32Array.of(origin);
    }
    const w = right-left+1, h = bottom-top+1;
    if (!pixels && w === width) pixels = previous.subarray(top*width, (bottom+1)*width);
    if (!pixels) {
      pixels = new Uint32Array(w*h);
      for (let y = top; y <= bottom; y++) {
        const start = y*width + left;
        pixels.set(previous.subarray(start, start+w), (y-top)*w);
      }
    }
    const {data, palette, bits} = indexFrame(pixels);
    if (!left && !top) {
      const i = data[0]*3;
      origin = (palette[i] << 16) | (palette[i+1] << 8) | palette[i+2];
    }
    if (first) {
      parts.push(Uint8Array.of(...new TextEncoder().encode('GIF89a'), ...word(width), ...word(height),
        0xf0 | (bits-1), 0, 0), palette,
        Uint8Array.of(0x21, 0xff, 11, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, 0, 0, 0));
    }
    // Disposal 1 leaves all unchanged pixels in place. Every image is opaque.
    parts.push(Uint8Array.of(0x21, 0xf9, 4, 4, ...word(delayCs), 0, 0,
      0x2c, ...word(left), ...word(top), ...word(w), ...word(h), first ? 0 : 0x80 | (bits-1)));
    if (!first) parts.push(palette);
    parts.push(lzw(data, Math.max(2, bits)));
  }

  function finish() {
    if (result) return result;
    if (!previous) throw new Error('Add at least one frame.');
    result = new Uint8Array(parts.reduce((n, part) => n + part.length, 1));
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    result[offset] = 0x3b;
    previous = null;
    parts.length = 0;
    return result;
  }
  return {addFrame, finish};
}
