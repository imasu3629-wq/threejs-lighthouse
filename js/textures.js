import * as THREE from 'three';
import { fbm3, pfbm2, hash3, clamp, mix, smoothstep } from './util.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function tex(c, srgb = false) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// fn(u, v, o): u,v は 0..1 (v は上向き)。o.r/g/b (sRGB 0..1), o.h (バンプ), o.rough を設定
function bake(w, h, fn) {
  const cc = canvas(w, h), bc = canvas(w, h), rc = canvas(w, h);
  const ci = cc.getContext('2d').createImageData(w, h);
  const bi = bc.getContext('2d').createImageData(w, h);
  const ri = rc.getContext('2d').createImageData(w, h);
  const o = { r: 0, g: 0, b: 0, h: 0.5, rough: 0.8 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      fn((x + 0.5) / w, 1 - (y + 0.5) / h, o);
      const i = (y * w + x) * 4;
      ci.data[i] = clamp(o.r, 0, 1) * 255;
      ci.data[i + 1] = clamp(o.g, 0, 1) * 255;
      ci.data[i + 2] = clamp(o.b, 0, 1) * 255;
      ci.data[i + 3] = 255;
      const hv = clamp(o.h, 0, 1) * 255;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = hv; bi.data[i + 3] = 255;
      const rv = clamp(o.rough, 0, 1) * 255;
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv; ri.data[i + 3] = 255;
    }
  }
  cc.getContext('2d').putImageData(ci, 0, 0);
  bc.getContext('2d').putImageData(bi, 0, 0);
  rc.getContext('2d').putImageData(ri, 0, 0);
  return { map: tex(cc, true), bump: tex(bc), rough: tex(rc) };
}

export function tiled(t, rx, ry) {
  const out = {};
  for (const k of ['map', 'bump', 'rough']) {
    const c = t[k].clone();
    c.needsUpdate = true;
    c.repeat.set(rx, ry);
    out[k] = c;
  }
  return out;
}

// ---------- 塔: 石積み + 塗装 + 風化 ----------
export function makeTowerTex(W = 1024, Hh = 1024, height = 11.05, r = 1.7) {
  const courseH = 0.3, nBlocks = 16, circ = 2 * Math.PI * r;
  return bake(W, Hh, (u, v, o) => {
    const yw = v * height, a = u * Math.PI * 2;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const yb = yw + (fbm3(cx * 2, yw * 3, cz * 2, 1) - 0.5) * 0.06;
    let kind = 2; // 0 granite, 1 white, 2 red
    if (yb < 1.3) kind = 0;
    else if (yb < 4.6) kind = 1;
    else if (yb < 6.8) kind = 2;
    else if (yb < 9.0) kind = 1;
    const course = Math.floor(yb / courseH), fy = yb / courseH - course;
    const bu = u * nBlocks + (course & 1) * 0.5;
    const bi = Math.floor(bu), fx = bu - bi;
    const dm = Math.min(Math.min(fx, 1 - fx) * (circ / nBlocks), Math.min(fy, 1 - fy) * courseH);
    const gw = kind === 0 ? 0.016 : 0.01;
    const face = smoothstep(gw, gw + 0.02, dm);
    const bt = hash3(course, ((bi % nBlocks) + nBlocks) % nBlocks, 5);
    const n1 = fbm3(cx * 0.9, yw * 0.6, cz * 0.9, 3);
    const n2 = fbm3(cx * 7, yw * 7, cz * 7, 2);
    const streak = smoothstep(0.52, 0.75, fbm3(cx * 5, yw * 0.25, cz * 5, 3));
    let br, bg, bb;
    if (kind === 1) { br = 0.9; bg = 0.89; bb = 0.85; }
    else if (kind === 2) { br = 0.6; bg = 0.12; bb = 0.09; }
    else { br = 0.47; bg = 0.46; bb = 0.45; }
    let tone = (0.88 + 0.24 * n2) * (0.94 + 0.12 * bt) * (0.9 + 0.2 * n1);
    if (kind !== 0) {
      const peel = smoothstep(0.66, 0.78, fbm3(cx * 2.6 + 9, yw * 2.6, cz * 2.6, 3)) * 0.85;
      br = mix(br, 0.62, peel); bg = mix(bg, 0.58, peel); bb = mix(bb, 0.52, peel);
    } else {
      tone *= 0.8 + 0.5 * fbm3(cx * 18, yw * 18, cz * 18, 2);
    }
    const damp = smoothstep(2.6, 0.2, yw) * smoothstep(0.4, 0.7, n1);
    tone *= 1 - (streak * 0.38 + damp * 0.35) * 0.6;
    const jf = 0.55 + 0.45 * face;
    o.r = mix(br * tone, 0.1, damp * 0.25) * jf;
    o.g = mix(bg * tone, 0.16, damp * 0.25) * jf;
    o.b = mix(bb * tone, 0.1, damp * 0.25) * jf;
    o.h = face * 0.6 + n2 * 0.25;
    o.rough = (kind === 2 ? 0.62 : 0.85) - damp * 0.25;
  });
}

// ---------- 花崗岩 (タイル) ----------
export function makeGraniteTex(S = 512) {
  return bake(S, S, (u, v, o) => {
    const n = pfbm2(u, v, 8, 8, 3, 1), sp = pfbm2(u, v, 96, 96, 2, 4);
    const k = 0.75 + 0.35 * n + (sp - 0.5) * 0.5;
    o.r = 0.5 * k; o.g = 0.49 * k; o.b = 0.48 * k;
    o.h = n * 0.5 + sp * 0.5;
    o.rough = 0.85;
  });
}

// ---------- 木板 ----------
export function makeWoodTex(planks = 5, S = 512, base = [0.36, 0.22, 0.12]) {
  return bake(S, S, (u, v, o) => {
    const pu = u * planks, pi = Math.floor(pu), f = pu - pi;
    const tone = 0.8 + 0.4 * hash3(pi, 3, 9);
    const grain = pfbm2(u, v, Math.max(planks * 8, 8), 3, 3, pi + 11);
    const rings = 0.5 + 0.5 * Math.sin((f * 10 + grain * 6) * Math.PI);
    const gap = smoothstep(0, 0.025, Math.min(f, 1 - f));
    const w = pfbm2(u, v, planks * 2, 12, 3, 7);
    const k = tone * (0.6 + 0.7 * grain) * (0.8 + 0.3 * rings);
    const wk = smoothstep(0.35, 0.75, w) * 0.5;
    let r = mix(base[0] * k, 0.45 * k, wk), g = mix(base[1] * k, 0.43 * k, wk), b = mix(base[2] * k, 0.4 * k, wk);
    const fyv = (v * 3) % 1;
    const dn = Math.min(Math.hypot((f - 0.14) * (S / planks), (fyv - 0.5) * (S / 3)), Math.hypot((f - 0.86) * (S / planks), (fyv - 0.5) * (S / 3)));
    if (planks > 1 && dn < 3.5) { r = g = b = 0.12; }
    const gk = 0.2 + 0.8 * gap;
    o.r = r * gk; o.g = g * gk; o.b = b * gk;
    o.h = gap * 0.7 + grain * 0.3;
    o.rough = 0.85;
  });
}

// ---------- スレート屋根 ----------
export function makeSlateTex(S = 512) {
  const rows = 8, cols = 6;
  return bake(S, S, (u, v, o) => {
    const rv = (1 - v) * rows, ri = Math.floor(rv), fy = rv - ri;
    const cu = u * cols + (ri & 1) * 0.5, ci = Math.floor(cu), fx = cu - ci;
    const gap = smoothstep(0, 0.04, fx) * smoothstep(0, 0.04, 1 - fx) * smoothstep(0, 0.03, 1 - fy);
    const t = hash3(ri, ((ci % cols) + cols) % cols, 5);
    const n = pfbm2(u, v, 24, 24, 3, 2);
    const moss = smoothstep(0.62, 0.8, pfbm2(u, v, 6, 6, 4, 8));
    const sh = 0.75 + 0.25 * smoothstep(0, 0.35, fy);
    const k = (0.75 + 0.5 * t) * (0.85 + 0.3 * n) * sh * (0.25 + 0.75 * gap);
    o.r = mix(0.2 * k, 0.1, moss * 0.6); o.g = mix(0.23 * k, 0.17, moss * 0.6); o.b = mix(0.27 * k, 0.06, moss * 0.6);
    o.h = gap * (0.4 + 0.6 * fy) + n * 0.1;
    o.rough = 0.7;
  });
}

// ---------- 銅 (緑青) ----------
export function makeCopperTex(S = 512) {
  return bake(S, S, (u, v, o) => {
    const s = (u * 12) % 1, seam = smoothstep(0, 0.03, Math.min(s, 1 - s));
    const p = pfbm2(u, v, 12, 6, 4, 3), st = pfbm2(u, v, 48, 3, 3, 4);
    const pat = smoothstep(0.4, 0.65, p * 0.6 + st * 0.5 + (1 - v) * 0.15);
    const k = 0.8 + 0.4 * st;
    o.r = mix(0.5 * k, 0.3 * k, pat) * (0.6 + 0.4 * seam);
    o.g = mix(0.28 * k, 0.58 * k, pat) * (0.6 + 0.4 * seam);
    o.b = mix(0.17 * k, 0.5 * k, pat) * (0.6 + 0.4 * seam);
    o.h = seam * 0.6 + st * 0.3;
    o.rough = mix(0.4, 0.75, pat);
  });
}

// ---------- レンガ ----------
export function makeBrickTex(S = 256) {
  const rows = 14, cols = 6;
  return bake(S, S, (u, v, o) => {
    const rv = v * rows, ri = Math.floor(rv), fy = rv - ri;
    const cu = u * cols + (ri & 1) * 0.5, ci = Math.floor(cu), fx = cu - ci;
    const face = smoothstep(0.03, 0.09, Math.min(fx, 1 - fx)) * smoothstep(0.06, 0.15, Math.min(fy, 1 - fy));
    const t = hash3(ri, ((ci % cols) + cols) % cols, 3), n = pfbm2(u, v, 32, 32, 2, 6);
    const k = (0.75 + 0.5 * t) * (0.85 + 0.3 * n);
    const rr = mix(0.7, 0.55 * k, face), gg = mix(0.68, 0.25 * k, face), bb = mix(0.62, 0.18 * k, face);
    o.r = rr; o.g = gg; o.b = bb; o.h = face; o.rough = 0.9;
  });
}

// ---------- 漆喰 ----------
export function makeStuccoTex(S = 512) {
  return bake(S, S, (u, v, o) => {
    const n = pfbm2(u, v, 6, 6, 4, 2), g = pfbm2(u, v, 64, 64, 2, 5);
    const st = smoothstep(0.55, 0.8, pfbm2(u, v, 4, 10, 3, 9));
    const k = (0.88 + 0.2 * n + (g - 0.5) * 0.12) * (1 - st * 0.18);
    o.r = 0.9 * k; o.g = 0.87 * k; o.b = 0.8 * k;
    o.h = g * 0.6 + n * 0.4; o.rough = 0.92;
  });
}

// ---------- 鉄 (錆) ----------
export function makeIronTex(S = 256) {
  return bake(S, S, (u, v, o) => {
    const n = pfbm2(u, v, 8, 8, 4, 1);
    const rust = smoothstep(0.55, 0.72, n);
    const k = 0.8 + 0.4 * pfbm2(u, v, 32, 32, 2, 4);
    o.r = mix(0.09, 0.35, rust) * k; o.g = mix(0.095, 0.15, rust) * k; o.b = mix(0.1, 0.06, rust) * k;
    o.h = n; o.rough = mix(0.5, 0.85, rust);
  });
}

// ---------- 岩のバンプ ----------
export function makeRockBump(S = 512) {
  return bake(S, S, (u, v, o) => {
    const a = pfbm2(u, v, 6, 6, 5, 3);
    const ridge = 1 - Math.abs(2 * pfbm2(u, v, 12, 12, 4, 8) - 1);
    const h = a * 0.55 + ridge * 0.45;
    o.r = o.g = o.b = h; o.h = h; o.rough = 0.95;
  });
}

// ---------- 水の法線マップ ----------
export function makeWaterNormals(N = 512, strength = 30) {
  const hgt = new Float32Array(N * N);
  const waves = [[1, 0, 1.0], [0, 2, 0.6], [3, 1, 0.45], [2, -3, 0.35], [7, 5, 0.18], [-9, 6, 0.12], [13, -11, 0.07]];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      let h = 0;
      for (const w of waves) h += w[2] * Math.sin(2 * Math.PI * (w[0] * u + w[1] * v) + w[0] * 1.7);
      h += 0.3 * pfbm2(u, v, 8, 8, 4, 3) * 4;
      hgt[y * N + x] = h;
    }
  }
  const c = canvas(N, N), cx = c.getContext('2d'), id = cx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N, xp = (x + 1) % N, ym = (y - 1 + N) % N, yp = (y + 1) % N;
      const dx = (hgt[y * N + xp] - hgt[y * N + xm]) * 0.5 * strength / N * 6;
      const dy = (hgt[yp * N + x] - hgt[ym * N + x]) * 0.5 * strength / N * 6;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * N + x) * 4;
      id.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      id.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255;
      id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      id.data[i + 3] = 255;
    }
  }
  cx.putImageData(id, 0, 0);
  return tex(c, false);
}

// ---------- 雲 ----------
export function makeCloudTexture(sunX, sunZ, S = 1024) {
  const c = canvas(S, S), cx = c.getContext('2d'), id = cx.createImageData(S, S);
  const sl = Math.hypot(sunX, sunZ); sunX /= sl; sunZ /= sl;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const dx = u - 0.5, dz = v - 0.5, rad = Math.hypot(dx, dz);
      const d = pfbm2(u, v, 5, 5, 6, 5);
      const cover = smoothstep(0.5, 0.78, d);
      const wisp = smoothstep(0.55, 0.8, pfbm2(u, v, 3, 20, 4, 9)) * 0.5;
      const alpha = Math.max(cover, wisp * 0.6) * (1 - smoothstep(0.35, 0.5, rad));
      const dot = rad > 1e-4 ? clamp((dx * sunX + dz * sunZ) / rad, 0, 1) : 0;
      const warm = dot * dot * smoothstep(0.05, 0.35, rad);
      const bright = 0.75 + 0.35 * (1 - cover);
      const i = (y * S + x) * 4;
      id.data[i] = mix(0.5, 1.0, warm) * bright * 255;
      id.data[i + 1] = mix(0.54, 0.6, warm) * bright * 255;
      id.data[i + 2] = mix(0.68, 0.38, warm) * bright * 255;
      id.data[i + 3] = alpha * 255;
    }
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 光のグロー ----------
export function makeGlowTexture(S = 256) {
  const c = canvas(S, S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,250,230,1)');
  gr.addColorStop(0.12, 'rgba(255,230,160,0.7)');
  gr.addColorStop(0.4, 'rgba(255,190,90,0.18)');
  gr.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const h = g.createLinearGradient(0, 0, S, 0);
  h.addColorStop(0, 'rgba(255,220,150,0)'); h.addColorStop(0.5, 'rgba(255,240,200,0.9)'); h.addColorStop(1, 'rgba(255,220,150,0)');
  g.fillStyle = h; g.fillRect(0, S / 2 - 1, S, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 煙 ----------
export function makeSmokeTexture(S = 128) {
  const c = canvas(S, S), cx = c.getContext('2d'), id = cx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.5) * 2, dy = (y / S - 0.5) * 2, d = Math.hypot(dx, dy);
      const n = pfbm2(x / S, y / S, 4, 4, 4, 2);
      const a = clamp(1 - d, 0, 1) ** 1.5 * (0.5 + n);
      const i = (y * S + x) * 4;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = 200;
      id.data[i + 3] = clamp(a, 0, 1) * 255;
    }
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 岩礁まわりの泡リング ----------
export function makeRingFoamTexture(S = 256) {
  const c = canvas(S, S), cx = c.getContext('2d'), id = cx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.5) * 2, dy = (y / S - 0.5) * 2, d = Math.hypot(dx, dy);
      const ring = smoothstep(0.3, 0.5, d) * smoothstep(1, 0.7, d);
      const lace = pfbm2(x / S, y / S, 16, 16, 4, 11);
      const a = smoothstep(0.35, 0.6, ring * 0.9 + lace * 0.5 - 0.15);
      const i = (y * S + x) * 4;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = 255;
      id.data[i + 3] = a * 255;
    }
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
