import * as THREE from 'three';
import { pfbm2, hash3, clamp, mix, smoothstep, worley } from './util.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// fn(u, v, o) で o.r/g/b (sRGB 0..1) と o.h (凹凸) を決める
function bake(S, fn) {
  const cc = canvas(S, S), bc = canvas(S, S);
  const ci = cc.getContext('2d').createImageData(S, S), bi = bc.getContext('2d').createImageData(S, S);
  const o = { r: 0, g: 0, b: 0, h: 0.5 };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      fn((x + 0.5) / S, 1 - (y + 0.5) / S, o);
      const i = (y * S + x) * 4;
      ci.data[i] = clamp(o.r, 0, 1) * 255; ci.data[i + 1] = clamp(o.g, 0, 1) * 255; ci.data[i + 2] = clamp(o.b, 0, 1) * 255; ci.data[i + 3] = 255;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = clamp(o.h, 0, 1) * 255; bi.data[i + 3] = 255;
    }
  }
  cc.getContext('2d').putImageData(ci, 0, 0);
  bc.getContext('2d').putImageData(bi, 0, 0);
  return { map: toTex(cc, true), bump: toTex(bc, false) };
}

export function tiled(t, rx, ry = rx) {
  const out = {};
  for (const k of ['map', 'bump']) {
    const c = t[k].clone();
    c.needsUpdate = true;
    c.repeat.set(rx, ry);
    out[k] = c;
  }
  return out;
}

// 地面の細部 (頂点カラーに乗算するので平均は明るめ)
export const groundDetail = (S = 512) => bake(S, (u, v, o) => {
  const n = pfbm2(u, v, 8, 8, 5, 1), f = pfbm2(u, v, 64, 64, 2, 3);
  const [f1, , id] = worley(u, v, 24, 9);
  const pebble = smoothstep(0.32, 0.22, f1) * (id > 0.7 ? 1 : 0);
  const k = 0.84 + 0.22 * n + (f - 0.5) * 0.14 + pebble * 0.12;
  o.r = k; o.g = k * 0.99; o.b = k * 0.96;
  o.h = n * 0.5 + f * 0.3 + pebble * 0.4;
});

// 石畳 (1タイル = 3m)
export const cobble = (S = 512) => bake(S, (u, v, o) => {
  const [f1, f2, id] = worley(u, v, 11, 4);
  const gap = smoothstep(0.03, 0.14, f2 - f1);
  const n = pfbm2(u, v, 32, 32, 3, 2), dirt = pfbm2(u, v, 4, 4, 3, 6);
  const k = (0.8 + 0.25 * id) * (0.85 + 0.3 * n) * (0.85 + 0.25 * dirt);
  const warm = hash3(Math.floor(id * 1000), 1, 2);
  o.r = mix(0.26, mix(0.47, 0.55, warm) * k, gap);
  o.g = mix(0.22, mix(0.44, 0.48, warm) * k, gap);
  o.b = mix(0.16, mix(0.4, 0.38, warm) * k, gap);
  o.h = gap * (1 - f1 * 0.6) + n * 0.1;
});

// 石積み (1タイル = 2m, 5段)
export const stoneBlocks = (S = 512) => bake(S, (u, v, o) => {
  const rows = 5, rv = v * rows, ri = Math.floor(rv), fy = rv - ri;
  const cols = 3 + (ri % 2), cu = u * cols + hash3(ri, 0, 3) * 0.7, ci = Math.floor(cu), fx = cu - ci;
  const face = smoothstep(0.015, 0.05, Math.min(fx, 1 - fx) / cols * 2) * smoothstep(0.03, 0.09, Math.min(fy, 1 - fy));
  const t = hash3(ri, ((ci % cols) + cols) % cols, 5), n = pfbm2(u, v, 16, 16, 4, 2), g = pfbm2(u, v, 96, 96, 2, 8);
  const k = (0.72 + 0.4 * t) * (0.85 + 0.3 * n) * (0.92 + 0.16 * g);
  const tint = hash3(ri, ci, 9);
  o.r = mix(0.62, mix(0.52, 0.6, tint) * k, face);
  o.g = mix(0.6, mix(0.5, 0.54, tint) * k, face);
  o.b = mix(0.55, mix(0.47, 0.46, tint) * k, face);
  o.h = face * (0.7 + 0.3 * n);
});

// ざらついた岩肌 (廃墟のブロック用)
export const roughStone = (S = 256) => bake(S, (u, v, o) => {
  const n = pfbm2(u, v, 6, 6, 5, 3), g = pfbm2(u, v, 48, 48, 2, 6);
  const moss = smoothstep(0.6, 0.75, pfbm2(u, v, 4, 4, 3, 11));
  const k = 0.75 + 0.35 * n + (g - 0.5) * 0.2;
  o.r = mix(0.5 * k, 0.28, moss * 0.6); o.g = mix(0.48 * k, 0.34, moss * 0.6); o.b = mix(0.44 * k, 0.16, moss * 0.6);
  o.h = n * 0.6 + g * 0.4;
});

// 漆喰 (色はマテリアル側で付ける)
export const plaster = (S = 512) => bake(S, (u, v, o) => {
  const n = pfbm2(u, v, 6, 6, 4, 2), g = pfbm2(u, v, 64, 64, 2, 5);
  const stain = smoothstep(0.55, 0.8, pfbm2(u, v, 4, 10, 3, 9));
  const k = (0.9 + 0.12 * n + (g - 0.5) * 0.1) * (1 - stain * 0.14);
  o.r = k; o.g = k * 0.98; o.b = k * 0.95;
  o.h = g * 0.6 + n * 0.4;
});

// 板材 (1タイル = 2m)
export const planks = (S = 512, n = 8, base = [0.45, 0.32, 0.2]) => bake(S, (u, v, o) => {
  const pu = u * n, pi = Math.floor(pu), f = pu - pi;
  const tone = 0.78 + 0.4 * hash3(pi, 3, 9);
  const grain = pfbm2(u, v, n * 8, 3, 3, pi + 11);
  const gap = smoothstep(0, 0.04, Math.min(f, 1 - f));
  const k = tone * (0.7 + 0.5 * grain) * (0.25 + 0.75 * gap);
  o.r = base[0] * k; o.g = base[1] * k; o.b = base[2] * k;
  o.h = gap * 0.7 + grain * 0.3;
});

// 木の梁 (継ぎ目なし)
export const timber = (S = 256) => bake(S, (u, v, o) => {
  const grain = pfbm2(u, v, 4, 40, 4, 3), n = pfbm2(u, v, 8, 8, 3, 7);
  const k = 0.6 + 0.6 * grain * (0.8 + 0.4 * n);
  o.r = 0.25 * k; o.g = 0.17 * k; o.b = 0.11 * k;
  o.h = grain;
});

// 素焼き瓦 (1タイル = 1.6m)
export const roofTiles = (S = 512) => bake(S, (u, v, o) => {
  const rows = 8, cols = 7, rv = (1 - v) * rows, ri = Math.floor(rv), fy = rv - ri;
  const cu = u * cols + (ri & 1) * 0.5, ci = Math.floor(cu), fx = cu - ci;
  const curve = Math.sin(fx * Math.PI);
  const t = hash3(ri, ((ci % cols) + cols) % cols, 4), n = pfbm2(u, v, 24, 24, 3, 2);
  const lap = smoothstep(0.0, 0.25, fy);
  const moss = smoothstep(0.65, 0.8, pfbm2(u, v, 5, 5, 4, 8));
  const k = (0.65 + 0.45 * curve) * (0.55 + 0.45 * lap) * (0.8 + 0.35 * t) * (0.9 + 0.2 * n);
  o.r = mix(0.62 * k, 0.25 * k, moss * 0.5); o.g = mix(0.3 * k, 0.3 * k, moss * 0.5); o.b = mix(0.2 * k, 0.12 * k, moss * 0.5);
  o.h = curve * 0.6 * lap + n * 0.1;
});

// スレート (1タイル = 1.6m)
export const slate = (S = 512) => bake(S, (u, v, o) => {
  const rows = 8, cols = 6, rv = (1 - v) * rows, ri = Math.floor(rv), fy = rv - ri;
  const cu = u * cols + (ri & 1) * 0.5, ci = Math.floor(cu), fx = cu - ci;
  const gap = smoothstep(0, 0.04, fx) * smoothstep(0, 0.04, 1 - fx) * smoothstep(0, 0.03, 1 - fy);
  const t = hash3(ri, ((ci % cols) + cols) % cols, 5), n = pfbm2(u, v, 24, 24, 3, 2);
  const k = (0.75 + 0.5 * t) * (0.85 + 0.3 * n) * (0.75 + 0.25 * smoothstep(0, 0.35, fy)) * (0.3 + 0.7 * gap);
  o.r = 0.22 * k; o.g = 0.25 * k; o.b = 0.29 * k;
  o.h = gap * (0.4 + 0.6 * fy) + n * 0.1;
});

// 縞の日除け
export function stripes(c1 = '#b8322a', c2 = '#efe6d2') {
  const c = canvas(256, 64), g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c2 : c1; g.fillRect(i * 32, 0, 32, 64); }
  return toTex(c, true);
}

// 看板の文字
export function signTexture(text) {
  const c = canvas(512, 112), g = c.getContext('2d');
  g.fillStyle = '#6b4a2c'; g.fillRect(0, 0, 512, 112);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(30,18,8,${0.05 + Math.random() * 0.1})`;
    g.fillRect(0, Math.random() * 112, 512, 1 + Math.random() * 2);
  }
  g.strokeStyle = '#3b2716'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 104);
  g.fillStyle = '#f3e7cf'; g.font = 'bold 60px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 60);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 水面の法線 (タイル可能)
export function waterNormals(N = 256, strength = 30) {
  const hgt = new Float32Array(N * N);
  const waves = [[1, 0, 1.0], [0, 2, 0.6], [3, 1, 0.45], [2, -3, 0.35], [7, 5, 0.18], [-9, 6, 0.12], [13, -11, 0.07]];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      let h = 0;
      for (const w of waves) h += w[2] * Math.sin(2 * Math.PI * (w[0] * u + w[1] * v) + w[0] * 1.7);
      hgt[y * N + x] = h + 1.2 * pfbm2(u, v, 8, 8, 4, 3);
    }
  }
  const c = canvas(N, N), cx = c.getContext('2d'), id = cx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N, xp = (x + 1) % N, ym = (y - 1 + N) % N, yp = (y + 1) % N;
      const dx = (hgt[y * N + xp] - hgt[y * N + xm]) * strength / N * 3;
      const dy = (hgt[yp * N + x] - hgt[ym * N + x]) * strength / N * 3;
      const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
      id.data[i] = (-dx / l * 0.5 + 0.5) * 255; id.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255;
      id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[i + 3] = 255;
    }
  }
  cx.putImageData(id, 0, 0);
  return toTex(c, false);
}

// 雲 (アルファ付き)
export function clouds(S = 512) {
  const c = canvas(S, S), cx = c.getContext('2d'), id = cx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, rad = Math.hypot(u - 0.5, v - 0.5);
      const d = pfbm2(u, v, 5, 5, 6, 5);
      const a = smoothstep(0.52, 0.75, d) * (1 - smoothstep(0.32, 0.5, rad));
      const b = 0.82 + 0.25 * (1 - smoothstep(0.55, 0.8, d));
      const i = (y * S + x) * 4;
      id.data[i] = 255 * b; id.data[i + 1] = 255 * b; id.data[i + 2] = 255 * Math.min(1, b * 1.04); id.data[i + 3] = a * 255;
    }
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function smoke(S = 128) {
  const c = canvas(S, S), cx = c.getContext('2d'), id = cx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot((x / S - 0.5) * 2, (y / S - 0.5) * 2), n = pfbm2(x / S, y / S, 4, 4, 4, 2);
      const i = (y * S + x) * 4;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = 210;
      id.data[i + 3] = clamp(clamp(1 - d, 0, 1) ** 1.5 * (0.5 + n), 0, 1) * 255;
    }
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
