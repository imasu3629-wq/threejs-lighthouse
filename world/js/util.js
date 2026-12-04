export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const a = hash3(xi, yi, zi), b = hash3(xi + 1, yi, zi);
  const c = hash3(xi, yi + 1, zi), d = hash3(xi + 1, yi + 1, zi);
  const e = hash3(xi, yi, zi + 1), f = hash3(xi + 1, yi, zi + 1);
  const g = hash3(xi, yi + 1, zi + 1), h = hash3(xi + 1, yi + 1, zi + 1);
  const x0 = a + (b - a) * u, x1 = c + (d - c) * u;
  const x2 = e + (f - e) * u, x3 = g + (h - g) * u;
  const y0 = x0 + (x1 - x0) * v, y1 = x2 + (x3 - x2) * v;
  return y0 + (y1 - y0) * w;
}

export function fbm3(x, y, z, oct = 5) {
  let a = 0, s = 0, amp = 1;
  for (let i = 0; i < oct; i++) {
    a += amp * noise3(x, y, z);
    s += amp;
    x *= 2; y *= 2; z *= 2; amp *= 0.5;
  }
  return a / s;
}

// タイル可能な 2D ノイズ。px,py は整数周期
export function pnoise2(x, y, px, py, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = fade(x - xi), v = fade(y - yi);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash3(x0, y0, seed), b = hash3(x1, y0, seed);
  const c = hash3(x0, y1, seed), d = hash3(x1, y1, seed);
  const t0 = a + (b - a) * u, t1 = c + (d - c) * u;
  return t0 + (t1 - t0) * v;
}

export function pfbm2(u, v, fx, fy, oct = 4, seed = 0) {
  let a = 0, s = 0, amp = 1;
  for (let i = 0; i < oct; i++) {
    a += amp * pnoise2(u * fx, v * fy, fx, fy, seed + i * 7);
    s += amp;
    fx *= 2; fy *= 2; amp *= 0.5;
  }
  return a / s;
}

// タイル可能なセルノイズ。[F1, F2, セルID]
export function worley(u, v, n, seed = 0) {
  const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy;
      const wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n;
      const px = cx + 0.15 + 0.7 * hash3(wx, wy, seed);
      const py = cy + 0.15 + 0.7 * hash3(wx, wy, seed + 1);
      const d = Math.hypot(x - px, y - py);
      if (d < f1) { f2 = f1; f1 = d; id = hash3(wx, wy, seed + 2); }
      else if (d < f2) f2 = d;
    }
  }
  return [f1, f2, id];
}

export const isTouchDevice = () =>
  (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) ||
  (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
