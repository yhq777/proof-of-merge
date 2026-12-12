// Two 24 × 24 bitmaps fit in 192 URL-safe characters. No server storage.
export const N = 24;
const pixels = N*N;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function encode(pair) {
  let code = '';
  for (const mask of pair) {
    for (let i = 0; i < pixels; i += 6) {
      let bits = 0;
      for (let j = 0; j < 6; ++j) bits = 2 * bits + mask[i+j];
      code += alphabet[bits];
    }
  }
  return code;
}

export function decode(code) {
  if (typeof code !== 'string' || code.length !== 2*pixels/6 || /[^A-Za-z0-9_-]/.test(code)) return null;
  return [0, 1].map(k => Uint8Array.from({length: pixels}, (_, i) => {
    const bits = alphabet.indexOf(code[Math.floor((i+k*pixels)/6)]);
    return (bits >> (5 - i%6)) & 1;
  }));
}

export function preset(name) {
  const mask = fn => Uint8Array.from({length: pixels}, (_, i) =>
    +fn(i % N - 11.5, Math.floor(i / N) - 11.5));
  if (name === 'blank') return [new Uint8Array(pixels), new Uint8Array(pixels)];
  if (name === 'monogram') return [
    mask((x,y) => Math.abs(y) < 10 && (y <= 1
      ? Math.abs(Math.abs(x)-Math.max(0,-y*.8)) < 2.35
      : Math.abs(x) < 2)),
    mask((x,y) => Math.abs(y) < 10 && Math.abs(x) < 9 && (Math.abs(x) >= 5 || Math.abs(y) < 2)),
  ];
  if (name === 'gate') return [
    mask((x,y) => Math.abs(y) < 10 && Math.abs(x) < 9 &&
        (y > 0 || Math.hypot(x, y) < 9.75) && (y > 0 ? Math.abs(x) > 4 : Math.hypot(x,y) >= 4)),
    mask((x,y) => Math.abs(y) < 10 && Math.abs(x) < (Math.abs(y) >= 7 ? 9 : 3)),
  ];
  return [
    mask((x,y) => Math.hypot(x,y)<10.9 && Math.hypot(x-6,y)>10.3),
    mask((x,y) => {
      const r = Math.hypot(x, y);
      return r > 4 && r < 9.5 + 1.4*Math.cos(12*Math.atan2(y,x));
    }),
  ];
}
