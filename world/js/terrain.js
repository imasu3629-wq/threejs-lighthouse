import * as THREE from 'three';
import { fbm3, mix, smoothstep, clamp } from './util.js';
import { WORLD, BOUND, VILLAGE_R, VILLAGE_H, PLAZA_R, LAKE, HILL, WINDMILL, PATHS, distToPaths, inHouse } from './layout.js';
import { tiled } from './textures.js';

// ---------- 高さ関数 ----------
function baseH(x, z) {
  let h = (fbm3(x * 0.011 + 3.1, z * 0.011 + 7.7, 0.5, 5) - 0.5) * 26 + 6;
  h += (fbm3(x * 0.045 + 9, z * 0.045, 3.3, 3) - 0.5) * 3.5;
  const dh = (x - HILL.x) ** 2 + (z - HILL.z) ** 2;
  h += HILL.h * Math.exp(-dh / (2 * HILL.s * HILL.s));
  // 湖以外に水たまりができないよう、低い所を持ち上げる
  if (h < 1.5) h = 1.5 - 0.8 * (1 - Math.exp(-(1.5 - h) / 0.8));
  return h;
}
export const HILL_TOP = baseH(HILL.x, HILL.z);
export const WINDMILL_H = baseH(WINDMILL.x, WINDMILL.z);

function rawHeight(x, z) {
  let h = baseH(x, z);
  const r = Math.hypot(x, z);
  h = mix(h, VILLAGE_H, smoothstep(VILLAGE_R + 16, VILLAGE_R, r));
  h = mix(h, WINDMILL_H, smoothstep(11, 5.5, Math.hypot(x - WINDMILL.x, z - WINDMILL.z)));
  h = mix(h, HILL_TOP, smoothstep(9.5, 6, Math.hypot(x - HILL.x, z - HILL.z)));
  // 道は周囲より少しなだらかに・低く
  h -= 0.12 * smoothstep(1.6, 0.6, distToPaths(x, z));
  // 湖 (岸の形をノイズで崩す)
  const la = Math.atan2(z - LAKE.z, x - LAKE.x);
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z) * (1 + (fbm3(Math.cos(la) * 1.5 + 20, Math.sin(la) * 1.5, 2, 3) - 0.5) * 0.5);
  // 岸まわりを低くなだらかにしてから湖底を掘る
  h = mix(h, Math.min(h, 1.4), smoothstep(LAKE.r * 2.0, LAKE.r * 1.05, dl));
  h = mix(h, -4.0, smoothstep(LAKE.r, LAKE.r * 0.3, dl));
  // 外周の山
  const a = Math.atan2(z, x);
  const rr = r * (1 + (fbm3(Math.cos(a) * 2 + 40, Math.sin(a) * 2, 5, 3) - 0.5) * 0.18);
  const m = smoothstep(BOUND, WORLD * 0.5 + 10, rr);
  h += m * m * 30 * (0.6 + 0.8 * fbm3(x * 0.025, z * 0.025, 9, 4));
  return h;
}

// ---------- グリッド ----------
let N = 256, W1 = 257, STEP = WORLD / N;
let grid = null, dens = null;

function bilinear(arr, x, z) {
  const gx = clamp((x + WORLD / 2) / STEP, 0, N - 0.0001), gz = clamp((z + WORLD / 2) / STEP, 0, N - 0.0001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * W1 + i;
  return mix(mix(arr[k], arr[k + 1], fx), mix(arr[k + W1], arr[k + W1 + 1], fx), fz);
}
export const heightAt = (x, z) => bilinear(grid, x, z);
export const densityAt = (x, z) => bilinear(dens, x, z);
export function slopeAt(x, z) {
  const e = 0.5;
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}

// 湖の桟橋: 湖への道の終点から湖の中心へ向かって伸ばす
export const PIER = { x: 0, z: 0, dx: 0, dz: 0, len: 11, startT: 0, deck: 0.6 };
function computePier() {
  const [sx, sz] = PATHS[1][PATHS[1].length - 1], dx = LAKE.x - sx, dz = LAKE.z - sz, l = Math.hypot(dx, dz);
  PIER.dx = dx / l; PIER.dz = dz / l;
  let t = 0;
  while (t < 30 && heightAt(sx + PIER.dx * t, sz + PIER.dz * t) > 0.45) t += 0.25;
  PIER.x = sx + PIER.dx * (t - 1); // 岸の 1m 手前から
  PIER.z = sz + PIER.dz * (t - 1);
}
// 桟橋上の点か (幅 2m)
export function onPier(x, z, margin = 0) {
  const ox = x - PIER.x, oz = z - PIER.z;
  const a = ox * PIER.dx + oz * PIER.dz, l = Math.abs(ox * PIER.dz - oz * PIER.dx);
  return a > -margin && a < PIER.len + margin && l < 1.0 + margin;
}

function srgb(c, r, g, b) { return c.setRGB(r, g, b, THREE.SRGBColorSpace); }

// 地面の色と草の密度
function groundColor(x, z, h, ny, out) {
  const n1 = fbm3(x * 0.05, z * 0.05, 1.3, 3), n2 = fbm3(x * 0.3, z * 0.3, 2.1, 2);
  let r = mix(0.22, 0.34, n1), g = mix(0.36, 0.45, n1), b = mix(0.11, 0.15, n1);
  const dry = smoothstep(0.55, 0.75, fbm3(x * 0.02 + 30, z * 0.02, 4, 3)) * 0.6;
  r = mix(r, 0.5, dry); g = mix(g, 0.47, dry); b = mix(b, 0.22, dry);
  const k = 0.85 + 0.3 * n2; r *= k; g *= k; b *= k;
  const rad = Math.hypot(x, z);
  const vil = smoothstep(VILLAGE_R - 3, VILLAGE_R - 9, rad) * smoothstep(0.3, 0.6, n2) * 0.7;
  r = mix(r, 0.42, vil); g = mix(g, 0.35, vil); b = mix(b, 0.24, vil);
  const path = smoothstep(1.9, 1.0, distToPaths(x, z) + (n2 - 0.5) * 0.8);
  r = mix(r, 0.46 * k, path); g = mix(g, 0.38 * k, path); b = mix(b, 0.27 * k, path);
  const sand = smoothstep(1.4, 0.6, h);
  r = mix(r, 0.62 * k, sand); g = mix(g, 0.56 * k, sand); b = mix(b, 0.42 * k, sand);
  const wet = smoothstep(0, -2, h);
  r = mix(r, 0.3, wet); g = mix(g, 0.3, wet); b = mix(b, 0.24, wet);
  const rock = Math.max(smoothstep(0.8, 0.62, ny), smoothstep(26, 36, h));
  r = mix(r, 0.42 * k, rock); g = mix(g, 0.41 * k, rock); b = mix(b, 0.39 * k, rock);
  const snow = smoothstep(40, 50, h) * smoothstep(0.6, 0.8, ny);
  r = mix(r, 0.92, snow); g = mix(g, 0.93, snow); b = mix(b, 0.95, snow);
  out.r = r; out.g = g; out.b = b;

  let d = (1 - path) * (1 - sand) * (1 - rock) * (1 - snow) * (1 - vil * 0.6) * (0.55 + 0.45 * smoothstep(0.3, 0.6, n1));
  if (rad < PLAZA_R + 0.6 || inHouse(x, z, 0.2)) d = 0;
  if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 3.6) d = 0;
  const dh = Math.hypot(x - HILL.x, z - HILL.z);
  if (dh > 2.8 && dh < 4.4) d = 0; // 廃墟の壁の下
  if (onPier(x, z, 0.3)) d = 0;
  out.d = d;
}

export function createTerrain(T, { segments = 256 } = {}) {
  N = segments; W1 = N + 1; STEP = WORLD / N;
  grid = new Float32Array(W1 * W1);
  dens = new Float32Array(W1 * W1);
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) grid[j * W1 + i] = rawHeight(-WORLD / 2 + i * STEP, -WORLD / 2 + j * STEP);
  }
  computePier();

  // PlaneGeometry の頂点順 (行 = z, 列 = x) はグリッドと一致する
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) pos.setY(k, grid[k]);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3), c = new THREE.Color(), o = {};
  const hdata = new Float32Array(W1 * W1 * 2);
  for (let k = 0; k < pos.count; k++) {
    groundColor(pos.getX(k), pos.getZ(k), grid[k], nor.getY(k), o);
    srgb(c, o.r, o.g, o.b);
    colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
    dens[k] = o.d;
    hdata[k * 2] = grid[k]; hdata[k * 2 + 1] = o.d;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const det = tiled(T.ground, WORLD / 4);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, map: det.map, bumpMap: det.bump, bumpScale: 1.2, roughness: 0.95,
  }));
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  // 草シェーダ用: R = 高さ, G = 草の密度
  const heightTex = new THREE.DataTexture(hdata, W1, W1, THREE.RGFormat, THREE.FloatType);
  heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter;
  heightTex.generateMipmaps = false;
  heightTex.needsUpdate = true;

  // ミニマップ画像 (北 = -z が上)
  const MS = 256, M = BOUND + 10, mc = document.createElement('canvas');
  mc.width = mc.height = MS;
  const mx = mc.getContext('2d'), img = mx.createImageData(MS, MS);
  for (let py = 0; py < MS; py++) {
    for (let px = 0; px < MS; px++) {
      const x = -M + (px + 0.5) / MS * 2 * M, z = -M + (py + 0.5) / MS * 2 * M, h = heightAt(x, z);
      const i = (py * MS + px) * 4;
      if (h < 0) { img.data[i] = 50; img.data[i + 1] = 105; img.data[i + 2] = 140; }
      else {
        const ny = 1 / Math.sqrt(1 + slopeAt(x, z) ** 2);
        groundColor(x, z, h, ny, o);
        const shade = 0.85 + Math.min(0.3, h * 0.012);
        img.data[i] = o.r * 255 * shade; img.data[i + 1] = o.g * 255 * shade; img.data[i + 2] = o.b * 255 * shade;
      }
      img.data[i + 3] = 255;
    }
  }
  mx.putImageData(img, 0, 0);

  return { mesh, heightTex, segments: N, minimap: mc, minimapExtent: M };
}
