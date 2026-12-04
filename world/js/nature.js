import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3, noise3, mulberry32, smoothstep, mix } from './util.js';
import { WORLD, BOUND, VILLAGE_R, HILL, WINDMILL, distToPaths } from './layout.js';
import { heightAt, densityAt, slopeAt, onPier } from './terrain.js';

const tmpC = new THREE.Color();

// 頂点カラーを付けた非インデックスジオメトリ。shade(y01) で下を暗くする
function part(geo, rgb, { jitter = 0, seed = 0, ao = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = p.count;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); }
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (jitter) {
      // 同じ位置は同じ量だけ動かすので面に隙間はできない
      const s = 1.7;
      x += (noise3(x * s + seed, y * s, z * s) - 0.5) * jitter;
      y += (noise3(x * s, y * s + seed, z * s) - 0.5) * jitter;
      z += (noise3(x * s, y * s, z * s + seed) - 0.5) * jitter;
      p.setXYZ(i, x, y, z);
    }
    const t = (y - minY) / Math.max(1e-6, maxY - minY);
    const k = 1 - ao * (1 - t);
    tmpC.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k, THREE.SRGBColorSpace);
    col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

function pineGeometry() {
  const parts = [part(new THREE.CylinderGeometry(0.12, 0.2, 2.4, 7).translate(0, 1.2, 0), [0.3, 0.2, 0.13])];
  const tiers = [[1.7, 2.6, 2.4], [1.35, 2.3, 3.5], [1.0, 2.0, 4.5], [0.6, 1.6, 5.4]];
  tiers.forEach(([r, h, y], i) => {
    parts.push(part(new THREE.ConeGeometry(r, h, 9, 2).translate(0, y, 0), [0.13 + i * 0.01, 0.25 + i * 0.015, 0.12], { jitter: 0.35, seed: i * 3, ao: 0.45 }));
  });
  return mergeGeometries(parts);
}

function broadGeometry() {
  const parts = [part(new THREE.CylinderGeometry(0.14, 0.26, 2.8, 7).translate(0, 1.4, 0), [0.32, 0.24, 0.16])];
  const br = new THREE.CylinderGeometry(0.06, 0.1, 1.4, 5);
  br.rotateZ(0.9); br.translate(0.5, 2.6, 0);
  parts.push(part(br, [0.32, 0.24, 0.16]));
  const blobs = [[0, 3.9, 0, 1.7], [1.1, 3.3, 0.5, 1.2], [-1.0, 3.4, -0.5, 1.3], [0.2, 4.8, -0.3, 1.1], [-0.3, 3.2, 1.0, 1.0]];
  blobs.forEach(([x, y, z, r], i) => {
    const g = new THREE.IcosahedronGeometry(r, 2).translate(x, y, z);
    parts.push(part(g, [0.2 + (i % 2) * 0.03, 0.36 + (i % 3) * 0.02, 0.13], { jitter: 0.7, seed: i * 5 + 1, ao: 0.5 }));
  });
  return mergeGeometries(parts);
}

function bushGeometry() {
  const parts = [];
  [[0, 0.45, 0, 0.7], [0.5, 0.35, 0.2, 0.5], [-0.45, 0.35, -0.15, 0.55]].forEach(([x, y, z, r], i) => {
    parts.push(part(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), [0.2, 0.33, 0.12], { jitter: 0.35, seed: i + 9, ao: 0.55 }));
  });
  return mergeGeometries(parts);
}

function rockGeometry() {
  const g = part(new THREE.IcosahedronGeometry(1, 3), [0.48, 0.46, 0.43], { jitter: 0.6, seed: 4, ao: 0.4 });
  // 上面に苔
  const p = g.attributes.position, nrm = g.attributes.normal, col = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const m = smoothstep(0.55, 0.85, nrm.getY(i)) * smoothstep(0.4, 0.6, noise3(p.getX(i) * 3, p.getY(i) * 3, p.getZ(i) * 3));
    tmpC.setRGB(0.24, 0.32, 0.14, THREE.SRGBColorSpace);
    col.setXYZ(i, mix(col.getX(i), tmpC.r, m), mix(col.getY(i), tmpC.g, m), mix(col.getZ(i), tmpC.b, m));
  }
  return g;
}

function flowerGeometry() {
  const stem = part(new THREE.CylinderGeometry(0.008, 0.01, 0.3, 3).translate(0, 0.15, 0), [0.2, 0.4, 0.15]);
  const head = new THREE.IcosahedronGeometry(0.045, 0).translate(0, 0.31, 0);
  return mergeGeometries([stem, part(head, [1, 1, 1])]);
}

// 植物を置いてよい場所か
function freeSpot(x, z, { pathGap = 3, villageGap = 3 } = {}) {
  const r = Math.hypot(x, z);
  if (r < VILLAGE_R + villageGap) return false;
  if (distToPaths(x, z) < pathGap) return false;
  if (Math.hypot(x - HILL.x, z - HILL.z) < 8) return false;
  if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 9) return false;
  if (onPier(x, z, 3)) return false;
  return true;
}

export function createNature({ physics, mobile, uniforms }) {
  const group = new THREE.Group();
  const rand = mulberry32(7);
  const dummy = new THREE.Object3D();
  const scale = mobile ? 0.55 : 1;

  // 木の揺れ (インスタンスごとに位相をずらす)
  const sway = (mat, amount) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float swayK = max(position.y - 1.5, 0.0) * ${amount.toFixed(3)};
          float ph = float(gl_InstanceID) * 1.37;
          transformed.x += sin(uTime * 1.3 + ph) * swayK;
          transformed.z += cos(uTime * 0.9 + ph * 1.7) * swayK * 0.8;`);
    };
    return mat;
  };

  // ---- 木 ----
  const treeMat = () => sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 0.02);
  const pines = new THREE.InstancedMesh(pineGeometry(), treeMat(), Math.round(1000 * scale));
  const broads = new THREE.InstancedMesh(broadGeometry(), treeMat(), Math.round(800 * scale));
  let np = 0, nb = 0;
  const R = WORLD / 2 - 6;
  for (let tries = 0; tries < 40000 && (np < pines.count || nb < broads.count); tries++) {
    const x = (rand() * 2 - 1) * R, z = (rand() * 2 - 1) * R;
    const forest = smoothstep(0.42, 0.62, fbm3(x * 0.02 + 50, z * 0.02, 1, 3));
    if (rand() > forest * 0.9 + 0.05) continue;
    const h = heightAt(x, z);
    if (h < 1.6 || h > 32 || slopeAt(x, z) > 0.75 || !freeSpot(x, z, { pathGap: 4.5 })) continue;
    const pine = h > 9 ? rand() < 0.85 : rand() < 0.35;
    const mesh = pine ? pines : broads;
    const idx = pine ? np : nb;
    if (idx >= mesh.count) continue;
    const s = 0.8 + rand() * 0.6;
    dummy.position.set(x, h - 0.15, z);
    dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
    dummy.scale.set(s, s * (0.85 + rand() * 0.35), s);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    mesh.setColorAt(idx, tmpC.setRGB(0.8 + rand() * 0.35, 0.85 + rand() * 0.3, 0.8 + rand() * 0.3));
    if (Math.hypot(x, z) < BOUND + 2) physics.addCircle(x, z, (pine ? 0.3 : 0.38) * s);
    if (pine) np++; else nb++;
  }
  pines.count = np; broads.count = nb;

  // ---- 低木 ----
  const bushes = new THREE.InstancedMesh(bushGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }), Math.round(900 * scale));
  let nbu = 0;
  for (let tries = 0; tries < 20000 && nbu < bushes.count; tries++) {
    const x = (rand() * 2 - 1) * R, z = (rand() * 2 - 1) * R, h = heightAt(x, z);
    const forest = smoothstep(0.35, 0.6, fbm3(x * 0.02 + 50, z * 0.02, 1, 3));
    if (rand() > forest * 0.7 + 0.12) continue;
    if (h < 1.2 || h > 26 || slopeAt(x, z) > 0.8 || !freeSpot(x, z, { pathGap: 2, villageGap: 0 })) continue;
    const s = 0.6 + rand() * 0.8;
    dummy.position.set(x, h - 0.1, z);
    dummy.rotation.set(0, rand() * 6.28, 0);
    dummy.scale.set(s, s * (0.7 + rand() * 0.4), s);
    dummy.updateMatrix();
    bushes.setMatrixAt(nbu, dummy.matrix);
    bushes.setColorAt(nbu, tmpC.setRGB(0.8 + rand() * 0.4, 0.85 + rand() * 0.3, 0.75 + rand() * 0.3));
    nbu++;
  }
  bushes.count = nbu;

  // ---- 岩 ----
  const rocks = new THREE.InstancedMesh(rockGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), Math.round(320 * scale));
  let nr = 0;
  for (let tries = 0; tries < 20000 && nr < rocks.count; tries++) {
    const x = (rand() * 2 - 1) * R, z = (rand() * 2 - 1) * R, h = heightAt(x, z);
    const sl = slopeAt(x, z);
    if (rand() > 0.15 + sl * 0.6) continue;
    if (h < -0.5 || h > 18 || sl > 0.9 || !freeSpot(x, z, { pathGap: 2.2, villageGap: 2 })) continue;
    const s = 0.25 + Math.pow(rand(), 2) * 1.6;
    dummy.position.set(x, h - s * 0.25, z);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(s * (0.9 + rand() * 0.5), s * (0.55 + rand() * 0.35), s * (0.9 + rand() * 0.5));
    dummy.updateMatrix();
    rocks.setMatrixAt(nr, dummy.matrix);
    rocks.setColorAt(nr, tmpC.setScalar(0.8 + rand() * 0.4));
    if (s > 0.6 && Math.hypot(x, z) < BOUND + 2) physics.addCircle(x, z, s * 0.95);
    nr++;
  }
  rocks.count = nr;

  // ---- 花 ----
  const palette = [[1, 1, 0.96], [1, 0.85, 0.2], [0.95, 0.45, 0.6], [0.6, 0.5, 0.95], [0.95, 0.3, 0.2]];
  const flowers = new THREE.InstancedMesh(flowerGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), Math.round(3000 * scale));
  let nf = 0;
  for (let tries = 0; tries < 60000 && nf < flowers.count; tries++) {
    const x = (rand() * 2 - 1) * BOUND, z = (rand() * 2 - 1) * BOUND;
    const patch = smoothstep(0.58, 0.72, fbm3(x * 0.06 + 13, z * 0.06, 7, 3));
    if (rand() > patch || densityAt(x, z) < 0.5) continue;
    const pc = palette[Math.floor(rand() * palette.length)];
    dummy.position.set(x, heightAt(x, z) - 0.02, z);
    dummy.rotation.set((rand() - 0.5) * 0.3, rand() * 6.28, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.8 + rand() * 0.9);
    dummy.updateMatrix();
    flowers.setMatrixAt(nf, dummy.matrix);
    flowers.setColorAt(nf, tmpC.setRGB(pc[0], pc[1], pc[2], THREE.SRGBColorSpace));
    nf++;
  }
  flowers.count = nf;

  for (const m of [pines, broads, bushes, rocks]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }
  group.add(flowers);
  return { group, counts: { pines: np, broads: nb, bushes: nbu, rocks: nr, flowers: nf } };
}

// ---------- 草: プレイヤーの周りのタイルを繰り返し使い、高さはテクスチャから読む ----------
export function createGrass({ heightTex, segments, mobile, uniforms }) {
  const COUNT = mobile ? 22000 : 70000, TILE = mobile ? 36 : 50;
  const segs = 3, pos = [], col = [], nrm = [], idx = [];
  const base = new THREE.Color().setRGB(0.22, 0.33, 0.1, THREE.SRGBColorSpace);
  const tip = new THREE.Color().setRGB(0.58, 0.66, 0.3, THREE.SRGBColorSpace);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, w = 0.032 * (1 - t * 0.85), c = base.clone().lerp(tip, t);
    pos.push(-w, t, 0.18 * t * t, w, t, 0.18 * t * t);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    nrm.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  const off = new Float32Array(COUNT * 3), rand = mulberry32(3);
  for (let i = 0; i < COUNT; i++) { off[i * 3] = rand() * TILE; off[i * 3 + 1] = rand() * TILE; off[i * 3 + 2] = rand(); }
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
  geo.instanceCount = COUNT;

  const center = new THREE.Vector2();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uTime: uniforms.uTime, uHeight: { value: heightTex }, uCenter: { value: center },
      uTile: { value: TILE }, uWorld: { value: WORLD }, uSeg: { value: segments },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform highp sampler2D uHeight; uniform vec2 uCenter;
        uniform float uTile; uniform float uWorld; uniform float uSeg;
        attribute vec3 aOffset;
        vec2 grassH(vec2 p) {
          vec2 g = clamp((p + uWorld * 0.5) / uWorld * uSeg, vec2(0.0), vec2(uSeg - 0.001));
          ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
          vec2 a = texelFetch(uHeight, i, 0).rg, b = texelFetch(uHeight, i + ivec2(1, 0), 0).rg;
          vec2 c = texelFetch(uHeight, i + ivec2(0, 1), 0).rg, d = texelFetch(uHeight, i + ivec2(1, 1), 0).rg;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }`)
      .replace('#include <begin_vertex>', `
        vec2 org = uCenter - uTile * 0.5;
        vec2 wp = org + mod(aOffset.xy - org, uTile);
        vec2 hd = grassH(wp);
        float rnd = aOffset.z;
        float fade = smoothstep(uTile * 0.5, uTile * 0.3, length(wp - uCenter));
        float keep = step(fract(rnd * 91.7), hd.g);
        float hgt = (0.2 + fract(rnd * 13.7) * 0.32) * fade * keep;
        float ang = rnd * 43.98;
        float ca = cos(ang), sa = sin(ang);
        vec3 p = position;
        p.x *= 0.8 + fract(rnd * 3.1) * 0.7;
        p.y *= hgt; p.z *= hgt;
        vec3 transformed = vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z);
        float wind = sin(uTime * 1.6 + wp.x * 0.35 + wp.y * 0.2) * 0.6 + sin(uTime * 2.9 + wp.x * 0.9 + wp.y * 0.7) * 0.25;
        float bend = position.y * position.y * hgt;
        transformed.x += wind * 0.22 * bend;
        transformed.z += wind * 0.08 * bend;
        transformed += vec3(wp.x, hd.r - 0.04, wp.y);
        #ifdef USE_COLOR
          vColor *= mix(0.7, 1.2, fract(rnd * 5.3));
        #endif`);
    // 両面とも上向きの法線で照らす (裏面が黒くならないように)
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; // 位置はシェーダで決まるのでカリングしない
  mesh.receiveShadow = false; // 地面すれすれなので地形の影で黒くなるのを避ける
  return { mesh, setCenter: (x, z) => center.set(x, z), count: COUNT };
}
