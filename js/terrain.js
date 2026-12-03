import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3, pfbm2, clamp, mix, smoothstep, mulberry32 } from './util.js';
import { H, alongOf, lateralOf, corridorHeight, blockedForGrass } from './layout.js';
import { tiled, makeRingFoamTexture } from './textures.js';

export const SIZE = 64;
export const N = 320;
let grid = null;

function rawHeight(x, z) {
  const r = Math.hypot(x, z), ang = Math.atan2(z, x);
  const warp = fbm3(Math.cos(ang) * 1.4 + 11, Math.sin(ang) * 1.4 + 3, 0.5, 3);
  const rr = r * (1 + (warp - 0.5) * 0.4);
  const t = clamp((16.5 - rr) / 7, 0, 1);
  const prof = t * t * (3 - 2 * t);
  let h = mix(-3.4, H, Math.pow(prof, 0.85));
  const cliff = smoothstep(0.02, 0.3, prof) * smoothstep(0.995, 0.75, prof);
  const n1 = fbm3(x * 0.22, z * 0.22, 1.7, 5);
  const n2 = fbm3(x * 0.9, z * 0.9, 3.1, 4);
  const n3 = fbm3(x * 3.2, z * 3.2, 6.3, 3);
  h += (n1 - 0.5) * 3.4 * cliff + (n2 - 0.5) * 1.0 * cliff + (n3 - 0.5) * 0.25 * cliff;
  const f = h / 0.55, fl = Math.floor(f), fr = f - fl;
  const terr = (fl + smoothstep(0.3, 0.7, fr)) * 0.55;
  h = mix(h, terr, 0.55 * cliff);
  h += (fbm3(x * 0.35, z * 0.35, 8.2, 3) - 0.5) * 0.4 * smoothstep(0.85, 1, prof) * smoothstep(3.2, 5, r);
  const a = alongOf(x, z), l = lateralOf(x, z);
  const cw = smoothstep(2.0, 1.3, Math.abs(l)) * smoothstep(7.0, 7.8, a) * smoothstep(15.6, 14.6, a);
  h = mix(h, corridorHeight(a), cw);
  return h;
}

export function heightAt(x, z) {
  if (!grid) return 0;
  const gx = clamp((x + SIZE / 2) / SIZE * N, 0, N - 0.001);
  const gz = clamp((z + SIZE / 2) / SIZE * N, 0, N - 0.001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const W = N + 1;
  const a = grid[j * W + i], b = grid[j * W + i + 1], c = grid[(j + 1) * W + i], d = grid[(j + 1) * W + i + 1];
  return mix(mix(a, b, fx), mix(c, d, fx), fz);
}

function slopeAt(x, z) {
  const e = 0.3;
  const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

function srgb(r, g, b) { return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); }

function makeRockGeometry(detail, rough, seed) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, v = new THREE.Vector3();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6, 4);
    const m = fbm3(v.x * 5 + seed, v.y * 5, v.z * 5, 3);
    v.multiplyScalar(1 + (n - 0.5) * rough + (m - 0.5) * rough * 0.25);
    p.setXYZ(i, v.x, v.y, v.z);
    const wet = 0.55 + 0.45 * smoothstep(-0.9, 0.1, v.y);
    const k = (0.7 + 0.5 * m) * wet;
    const c = srgb(0.4 * k, 0.38 * k, 0.35 * k);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function bladeGeometry() {
  const segs = 4, w0 = 0.035;
  const pos = [], col = [], idx = [];
  const cb = srgb(0.07, 0.13, 0.03), ct = srgb(0.42, 0.52, 0.18), c = new THREE.Color();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, y = t, z = 0.12 * t * t, w = w0 * (1 - t * t * 0.95);
    c.copy(cb).lerp(ct, t);
    if (i < segs) {
      pos.push(-w, y, z, w, y, z);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    } else {
      pos.push(0, y, z);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < segs - 1; i++) {
    const a = 2 * i, b = a + 1, cc = a + 2, d = a + 3;
    idx.push(a, b, cc, b, d, cc);
  }
  idx.push(2 * (segs - 1), 2 * (segs - 1) + 1, 2 * segs);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nrm = [];
  for (let i = 0; i < pos.length / 3; i++) nrm.push(0, 0.7, 0.7);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

export function createTerrain(T) {
  const group = new THREE.Group();
  const rand = mulberry32(2024);

  // ----- 高さグリッド -----
  const W = N + 1;
  grid = new Float32Array(W * W);
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      grid[j * W + i] = rawHeight(-SIZE / 2 + (i / N) * SIZE, -SIZE / 2 + (j / N) * SIZE);
    }
  }

  // ----- 地形メッシュ -----
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) pos.setY(k, grid[k]);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const rock = new THREE.Color(), tmp = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), h = pos.getY(k), z = pos.getZ(k), ny = nor.getY(k);
    const n2 = fbm3(x * 0.8 + 20, z * 0.8, h * 0.8, 3), n3 = fbm3(x * 4, z * 4, h * 4, 3);
    const lt = 0.5 + 0.5 * Math.sin(h * 7 + n2 * 3);
    const kk = (0.8 + 0.4 * lt) * (0.8 + 0.4 * n3);
    rock.setRGB(mix(0.33, 0.28, n2) * kk, mix(0.31, 0.3, n2) * kk, mix(0.28, 0.32, n2) * kk, THREE.SRGBColorSpace);
    const wet = smoothstep(2, 0, h);
    rock.multiplyScalar(1 - 0.5 * wet);
    const alg = smoothstep(1.2, 0.4, h) * smoothstep(-0.8, -0.1, h) * smoothstep(0.45, 0.7, n3);
    rock.lerp(tmp.setRGB(0.1, 0.17, 0.1, THREE.SRGBColorSpace), alg * 0.8);
    const lich = smoothstep(0.62, 0.75, fbm3(x * 1.5, z * 1.5, h * 1.5 + 9, 3)) * smoothstep(1.5, 2.5, h) * 0.5;
    rock.lerp(tmp.setRGB(0.55, 0.52, 0.28, THREE.SRGBColorSpace), lich);
    const guano = smoothstep(0.7, 0.8, fbm3(x * 2.2 + 5, z * 2.2, h * 2.2, 3)) * smoothstep(2, 3, h) * smoothstep(0.85, 0.5, ny) * 0.6;
    rock.lerp(tmp.setRGB(0.8, 0.8, 0.78, THREE.SRGBColorSpace), guano);
    const g = Math.max(smoothstep(0.72, 0.9, ny) * smoothstep(H - 1.3, H - 0.5, h), smoothstep(0.85, 0.95, ny) * smoothstep(1.5, 2, h) * 0.7);
    const dirt = smoothstep(0.5, 0.7, fbm3(x * 1.2, z * 1.2, 4, 3));
    tmp.setRGB(mix(0.17, 0.28, dirt) * (0.7 + 0.6 * n3), mix(0.27, 0.2, dirt) * (0.7 + 0.6 * n3), mix(0.07, 0.12, dirt) * (0.7 + 0.6 * n3), THREE.SRGBColorSpace);
    rock.lerp(tmp, g);
    colors[k * 3] = rock.r; colors[k * 3 + 1] = rock.g; colors[k * 3 + 2] = rock.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const rb = tiled(T.rock, 18, 18);
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, bumpMap: rb.bump, bumpScale: 1.5,
  }));
  terrain.castShadow = true; terrain.receiveShadow = true;
  group.add(terrain);

  // ----- 草 -----
  const grassUniforms = { uTime: { value: 0 } };
  const bladeMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  bladeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float sway = sin(uTime*1.7 + ip.x*0.9 + ip.z*0.6)*0.5 + sin(uTime*3.1 + ip.x*2.3 + ip.z*1.7)*0.15;
          float bend = position.y*position.y;
          transformed.x += sway*0.35*bend;
          transformed.z += cos(uTime*1.3 + ip.z)*0.1*bend;
        #endif`);
  };
  const MAXG = 36000;
  const grass = new THREE.InstancedMesh(bladeGeometry(), bladeMat, MAXG);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  let gc = 0;
  for (let tries = 0; tries < MAXG * 4 && gc < MAXG; tries++) {
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 11;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const h = heightAt(x, z);
    if (h < 1.6) continue;
    if (slopeAt(x, z) > 0.55) continue;
    if (blockedForGrass(x, z)) continue;
    if (h < H - 1.2 && rand() > 0.35) continue;
    dummy.position.set(x, h - 0.02, z);
    dummy.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
    dummy.scale.set(0.8 + rand() * 0.8, 0.25 + rand() * 0.4, 1);
    dummy.updateMatrix();
    grass.setMatrixAt(gc, dummy.matrix);
    col.setScalar(0.75 + rand() * 0.5);
    grass.setColorAt(gc, col);
    gc++;
  }
  grass.count = gc;
  grass.receiveShadow = true;
  group.add(grass);

  // ----- 花 -----
  const flowerPalette = [[1, 1, 0.95], [1, 0.85, 0.2], [0.95, 0.55, 0.7], [0.65, 0.5, 0.9]];
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 5, 4), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 600);
  let fc = 0;
  for (let tries = 0; tries < 5000 && fc < 600; tries++) {
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 10;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr, h = heightAt(x, z);
    if (h < H - 0.8 || slopeAt(x, z) > 0.4 || blockedForGrass(x, z)) continue;
    dummy.position.set(x, h + 0.18 + rand() * 0.18, z);
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.7 + rand() * 0.8); dummy.updateMatrix();
    flowers.setMatrixAt(fc, dummy.matrix);
    const pc = flowerPalette[Math.floor(rand() * flowerPalette.length)];
    flowers.setColorAt(fc, col.setRGB(pc[0], pc[1], pc[2], THREE.SRGBColorSpace));
    fc++;
  }
  flowers.count = fc;
  group.add(flowers);

  // ----- 岩 (岸辺の転石 + 岩礁) -----
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const boulderGeo = makeRockGeometry(4, 0.7, 3.3);
  const stacks = [[-20, -4, 3.2], [-9, -22, 2.4], [18, -16, 2.8], [-24, 12, 2.0], [4, -26, 3.6], [24, -4, 2.2]];
  const nB = 45;
  const boulders = new THREE.InstancedMesh(boulderGeo, rockMat, nB + stacks.length);
  let bc = 0;
  for (let tries = 0; tries < 3000 && bc < nB; tries++) {
    const a = rand() * Math.PI * 2, rr = 8 + rand() * 9;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr, h = heightAt(x, z);
    if (h < -0.4 || h > 2.5) continue;
    if (Math.abs(lateralOf(x, z)) < 3.2 && alongOf(x, z) > 10) continue;
    const s = 0.3 + rand() * 0.9;
    dummy.position.set(x, h + s * 0.2, z);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(s * (0.9 + rand() * 0.5), s * (0.6 + rand() * 0.4), s * (0.9 + rand() * 0.5));
    dummy.updateMatrix();
    boulders.setMatrixAt(bc, dummy.matrix);
    boulders.setColorAt(bc, col.setScalar(0.8 + rand() * 0.5));
    bc++;
  }
  const ringTex = makeRingFoamTexture();
  const ringMat = new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, opacity: 0.8, fog: true });
  for (const [x, z, s] of stacks) {
    dummy.position.set(x, s * 0.7, z);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.scale.set(s, s * 1.5, s * (0.9 + rand() * 0.3));
    dummy.updateMatrix();
    boulders.setMatrixAt(bc, dummy.matrix);
    boulders.setColorAt(bc, col.setScalar(1));
    bc++;
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(s * 4.2, s * 4.2), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.04, z);
    group.add(ring);
  }
  boulders.count = bc;
  boulders.castShadow = boulders.receiveShadow = true;
  group.add(boulders);

  // ----- ハリエニシダ風の低木 -----
  const shrubGeo = makeRockGeometry(2, 0.5, 9.1);
  shrubGeo.deleteAttribute('color');
  const shrubs = new THREE.InstancedMesh(shrubGeo, new THREE.MeshStandardMaterial({ color: 0x2c4a1e, roughness: 0.95, flatShading: true }), 16);
  let sc = 0;
  for (let tries = 0; tries < 2000 && sc < 16; tries++) {
    const a = rand() * Math.PI * 2, rr = 6 + rand() * 3;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr, h = heightAt(x, z);
    if (h < H - 0.6 || blockedForGrass(x, z) || Math.abs(lateralOf(x, z)) < 2.5) continue;
    const s = 0.35 + rand() * 0.35;
    dummy.position.set(x, h + s * 0.3, z);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.scale.set(s * 1.3, s * 0.8, s * 1.3);
    dummy.updateMatrix();
    shrubs.setMatrixAt(sc, dummy.matrix);
    shrubs.setColorAt(sc, col.setRGB(0.8 + rand() * 0.4, 0.9 + rand() * 0.3, 0.7 + rand() * 0.3));
    sc++;
  }
  shrubs.count = sc;
  shrubs.castShadow = shrubs.receiveShadow = true;
  group.add(shrubs);

  // ----- 海岸の泡 -----
  const FS = 1024, fc2 = document.createElement('canvas');
  fc2.width = fc2.height = FS;
  const fctx = fc2.getContext('2d'), fid = fctx.createImageData(FS, FS);
  for (let y = 0; y < FS; y++) {
    for (let x = 0; x < FS; x++) {
      const wx = -SIZE / 2 + (x + 0.5) / FS * SIZE, wz = -SIZE / 2 + (y + 0.5) / FS * SIZE;
      const h = heightAt(wx, wz);
      const u = x / FS, v = y / FS;
      const c = smoothstep(-1.1, 0.0, h);
      const lace = pfbm2(u, v, 96, 96, 4, 17), lace2 = pfbm2(u, v, 24, 24, 3, 5);
      const a = smoothstep(0.55, 0.85, c * 0.75 + lace * 0.55 + (lace2 - 0.5) * 0.4) * smoothstep(-1.3, -0.2, h);
      const i = (y * FS + x) * 4;
      fid.data[i] = fid.data[i + 1] = fid.data[i + 2] = 255;
      fid.data[i + 3] = a * 255;
    }
  }
  fctx.putImageData(fid, 0, 0);
  const foamTex = new THREE.CanvasTexture(fc2);
  foamTex.colorSpace = THREE.SRGBColorSpace;
  const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.7 });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), foamMat);
  foam.rotation.x = -Math.PI / 2; foam.position.y = 0.04;
  group.add(foam);

  function update(t) {
    grassUniforms.uTime.value = t;
    foamMat.opacity = 0.55 + 0.25 * Math.sin(t * 0.9);
    ringMat.opacity = 0.65 + 0.2 * Math.sin(t * 0.7 + 1);
  }
  return { group, update, heightAt };
}
