import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm3 } from './util.js';
import { HOUSES, VILLAGE_H, PLAZA_R, HILL, WINDMILL, PATHS, LAKE } from './layout.js';
import { heightAt, HILL_TOP, WINDMILL_H, PIER } from './terrain.js';
import * as TX from './textures.js';

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
}

// 静的な部品をマテリアルごとに 1 メッシュへまとめる。UV は面の向きに応じたワールド座標 (m 単位)
class Batcher {
  constructor() { this.lists = new Map(); }
  add(geo, mat, matrix, keepUV = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(matrix);
    if (!keepUV) boxUV(g, mat.userData.uvScale || 1);
    if (!this.lists.has(mat)) this.lists.set(mat, []);
    this.lists.get(mat).push(g);
  }
  build(parent, { shadows = true } = {}) {
    for (const [mat, list] of this.lists) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = shadows && !mat.transparent;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    this.lists.clear();
  }
}

function boxUV(g, s) {
  const p = g.attributes.position, uv = g.attributes.uv;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(b.clone().sub(a)).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      if (ay >= ax && ay >= az) uv.setXY(i + k, x / s, z / s);
      else if (ax >= az) uv.setXY(i + k, z / s, y / s);
      else uv.setXY(i + k, x / s, y / s);
    }
  }
}

// UV を (幅, 高さ) / s に拡大した箱 (屋根など向きのある素材用)
function scaledBox(w, h, d, su, sv) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

// 切妻の三角形 (x = ±w/2 の 2 面)
function gableEnds(w, d, R) {
  const v = [
    w / 2, 0, -d / 2, w / 2, R, 0, w / 2, 0, d / 2,
    -w / 2, 0, -d / 2, -w / 2, 0, d / 2, -w / 2, R, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

function mat(opts, uvScale) {
  const m = new THREE.MeshStandardMaterial(opts);
  m.userData.uvScale = uvScale;
  return m;
}

export function createVillage({ physics, mobile }) {
  const group = new THREE.Group();
  const B = new Batcher();
  const rand = mulberry32(11);

  // ---- マテリアル ----
  const T = {
    stone: TX.stoneBlocks(), plaster: TX.plaster(), planks: TX.planks(), timber: TX.timber(),
    tiles: TX.roofTiles(), slate: TX.slate(), cobble: TX.cobble(), rough: TX.roughStone(),
  };
  const stone = mat({ map: T.stone.map, bumpMap: T.stone.bump, bumpScale: 2, roughness: 0.9 }, 2);
  const plasterCols = [0xf1ece0, 0xe9d9b8, 0xe7cfc4, 0xdfe3e0];
  const plasters = plasterCols.map((c) => mat({ color: c, map: T.plaster.map, bumpMap: T.plaster.bump, bumpScale: 1.5, roughness: 0.95 }, 3));
  const wood = mat({ map: T.planks.map, bumpMap: T.planks.bump, bumpScale: 2, roughness: 0.85 }, 2);
  const beam = mat({ map: T.timber.map, bumpMap: T.timber.bump, bumpScale: 1, roughness: 0.85 }, 1.5);
  const tiles = mat({ map: T.tiles.map, bumpMap: T.tiles.bump, bumpScale: 3, roughness: 0.8 }, 1);
  const slate = mat({ map: T.slate.map, bumpMap: T.slate.bump, bumpScale: 3, roughness: 0.7 }, 1);
  const cobble = mat({ map: T.cobble.map, bumpMap: T.cobble.bump, bumpScale: 3, roughness: 0.85 }, 3);
  const rough = mat({ map: T.rough.map, bumpMap: T.rough.bump, bumpScale: 2, roughness: 0.95 }, 1);
  const paint = mat({ color: 0xf2efe8, roughness: 0.6 }, 1);
  const shutterCols = [0x2f5d4a, 0x24506e, 0x7a2e24, 0x5b4a7a].map((c) => mat({ color: c, map: T.planks.map, roughness: 0.7 }, 0.6));
  const glass = mat({ color: 0x1c2228, roughness: 0.05, metalness: 0.4, emissive: 0x3a2410, emissiveIntensity: 0.25 }, 1);
  const iron = mat({ color: 0x24262a, roughness: 0.5, metalness: 0.7 }, 1);
  const cloth = mat({ color: 0xece4d0, roughness: 0.95, side: THREE.DoubleSide }, 1);
  const waterDark = mat({ color: 0x0c1a1e, roughness: 0.05, metalness: 0.2 }, 1);
  const hay = mat({ color: 0xc9a85a, map: T.timber.map, roughness: 1 }, 1);
  const fruitMats = [0xd8661c, 0xb81f1a, 0x9bbf2a].map((c) => mat({ color: c, roughness: 0.5 }, 1));
  const flowerMats = [0xd8344a, 0xf2c230, 0xf4f0f6].map((c) => mat({ color: c, roughness: 0.7 }, 1));
  const lampGlass = new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0xffb860, emissiveIntensity: 0.6 });
  lampGlass.userData.uvScale = 1;
  const awning = new THREE.MeshStandardMaterial({ map: TX.stripes(), roughness: 0.9, side: THREE.DoubleSide });

  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r1, r2, h, s = 12) => new THREE.CylinderGeometry(r1, r2, h, s);

  // ================= 家 =================
  const chimneys = [];
  HOUSES.forEach((h, hi) => {
    const HM = M(h.x, VILLAGE_H, h.z, 0, h.rot, 0);
    const add = (g, m, local, keep) => B.add(g, m, HM.clone().multiply(local), keep);
    const { w, d, wallH } = h, P = 0.45, R = d * 0.42, wall = plasters[h.color];
    const roofMat = h.roof === 0 ? tiles : slate;

    add(box(w + 0.3, P + 0.3, d + 0.3), stone, M(0, P / 2 - 0.15, 0));
    add(box(w, wallH, d), wall, M(0, P + wallH / 2, 0));
    add(gableEnds(w, d, R), wall, M(0, P + wallH, 0));
    // 屋根: 棟は x 方向。s = +1 が正面側
    const th = Math.atan2(R, d / 2), slabLen = (d / 2) / Math.cos(th) + 0.45, slabW = w + 0.6, t = 0.12;
    for (const s of [1, -1]) {
      const dir = [0, -Math.sin(th), s * Math.cos(th)], nrm = [0, Math.cos(th), s * Math.sin(th)];
      const off = slabLen / 2 - 0.06;
      add(scaledBox(slabW, t, slabLen, slabW / 1.6, slabLen / 1.6), roofMat,
        M(dir[0] * off + nrm[0] * t / 2, P + wallH + R + dir[1] * off + nrm[1] * t / 2, dir[2] * off + nrm[2] * t / 2, s * th, 0, 0), true);
      // 破風板
      for (const sx of [1, -1]) {
        add(box(0.06, 0.22, slabLen), paint, M(sx * (slabW / 2), P + wallH + R + dir[1] * off - 0.02, dir[2] * off, s * th, 0, 0));
      }
    }
    add(cyl(0.1, 0.1, slabW, 8), roofMat, M(0, P + wallH + R + 0.06, 0, 0, 0, Math.PI / 2));

    // 煙突
    if (h.chimney) {
      const cx = w / 2 - 0.8, cz = -d / 4, ch = R + 1.0;
      add(box(0.6, ch, 0.6), stone, M(cx, P + wallH + ch / 2, cz));
      add(box(0.75, 0.1, 0.75), stone, M(cx, P + wallH + ch + 0.05, cz));
      chimneys.push(new THREE.Vector3(cx, P + wallH + ch + 0.2, cz).applyMatrix4(HM));
    }

    // 面ごとの配置: 0 正面 (+z), 1 背面, 2 右 (+x), 3 左
    const faces = [
      { m: M(0, 0, d / 2), span: w }, { m: M(0, 0, -d / 2, 0, Math.PI, 0), span: w },
      { m: M(w / 2, 0, 0, 0, Math.PI / 2, 0), span: d }, { m: M(-w / 2, 0, 0, 0, -Math.PI / 2, 0), span: d },
    ];
    const onFace = (f, g, m, local, keep) => add(g, m, faces[f].m.clone().multiply(local), keep);

    // 扉と石段
    onFace(0, box(0.95, 2.0, 0.08), shutterCols[hi % 4], M(h.doorX, P + 1.0, 0.04));
    onFace(0, box(0.12, 2.15, 0.12), paint, M(h.doorX - 0.53, P + 1.07, 0.05));
    onFace(0, box(0.12, 2.15, 0.12), paint, M(h.doorX + 0.53, P + 1.07, 0.05));
    onFace(0, box(1.2, 0.14, 0.14), paint, M(h.doorX, P + 2.15, 0.05));
    onFace(0, box(1.3, 0.2, 0.5), stone, M(h.doorX, P - 0.1, 0.4));
    onFace(0, box(1.3, 0.2, 0.4), stone, M(h.doorX, P - 0.3, 0.75));
    onFace(0, new THREE.SphereGeometry(0.04, 8, 6), iron, M(h.doorX + 0.32, P + 1.0, 0.1));

    // 窓
    const fh = wallH / h.floors;
    const windowAt = (f, u, y, withShutter, flowerBox) => {
      const ww = 0.75, wh = 0.95;
      onFace(f, box(ww, wh, 0.03), glass, M(u, y, 0.01));
      onFace(f, box(ww + 0.16, 0.08, 0.1), paint, M(u, y + wh / 2 + 0.04, 0.04));
      onFace(f, box(0.08, wh, 0.1), paint, M(u - ww / 2 - 0.04, y, 0.04));
      onFace(f, box(0.08, wh, 0.1), paint, M(u + ww / 2 + 0.04, y, 0.04));
      onFace(f, box(0.04, wh, 0.05), paint, M(u, y, 0.04));
      onFace(f, box(ww, 0.04, 0.05), paint, M(u, y + 0.1, 0.04));
      onFace(f, box(ww + 0.3, 0.08, 0.22), stone, M(u, y - wh / 2 - 0.04, 0.08));
      if (withShutter) {
        for (const s of [-1, 1]) onFace(f, box(ww / 2, wh, 0.04), shutterCols[hi % 4], M(u + s * (ww * 0.75 + 0.12), y, 0.06, 0, s * 0.15, 0));
      }
      if (flowerBox) {
        onFace(f, box(ww + 0.1, 0.18, 0.22), wood, M(u, y - wh / 2 - 0.17, 0.2));
        for (let k = 0; k < 6; k++) {
          onFace(f, new THREE.IcosahedronGeometry(0.07, 0), flowerMats[(k + hi) % 3], M(u - ww / 2 + 0.1 + k * (ww - 0.2) / 5, y - wh / 2 - 0.04, 0.22));
        }
      }
    };
    for (let fl = 0; fl < h.floors; fl++) {
      const y = P + fl * fh + fh * 0.55;
      for (const f of [0, 1]) {
        const n = Math.max(2, Math.floor(w / 1.6)), sp = w / n;
        for (let k = 0; k < n; k++) {
          const u = -w / 2 + sp * (k + 0.5);
          if (f === 0 && fl === 0 && Math.abs(u - h.doorX) < 1.0) continue;
          windowAt(f, f === 0 ? u : -u, y, h.shutters && f === 0, f === 0 && fl === 0 && (k + hi) % 2 === 0);
        }
      }
      for (const f of [2, 3]) windowAt(f, 0, y, false, false);
    }

    // 木組み (2 階建て)
    if (h.floors === 2) {
      for (let f = 0; f < 4; f++) {
        const span = faces[f].span;
        for (const y of [P + 0.07, P + fh, P + wallH - 0.07]) onFace(f, box(span + 0.02, 0.16, 0.06), beam, M(0, y, 0.03));
        for (const u of [-span / 2 + 0.07, span / 2 - 0.07]) onFace(f, box(0.16, wallH, 0.06), beam, M(u, P + wallH / 2, 0.03));
        if (f >= 2) continue;
        const n = Math.max(2, Math.floor(w / 1.6)), sp = w / n;
        for (let k = 1; k < n; k++) {
          const u = -w / 2 + sp * k;
          onFace(f, box(0.14, fh, 0.06), beam, M(u, P + fh * 1.5, 0.03));
        }
        // 窓の下の腰壁に X 字の筋交い
        for (let k = 0; k < n; k++) {
          const u = -w / 2 + sp * (k + 0.5), bw = 0.7, bh = fh * 0.3, y = P + fh + bh / 2 + 0.1;
          const ang = Math.atan2(bw, bh), len = Math.hypot(bw, bh);
          onFace(f, box(0.09, len, 0.05), beam, M(u, y, 0.035, 0, 0, ang));
          onFace(f, box(0.09, len, 0.05), beam, M(u, y, 0.035, 0, 0, -ang));
        }
      }
    }

    // 縦樋
    add(cyl(0.04, 0.04, wallH + 0.3, 8), iron, M(w / 2 + 0.12, P + wallH / 2, d / 2 + 0.1));

    physics.addBox(h.x, h.z, w / 2 + 0.15, d / 2 + 0.15, h.rot);
    // 家の脇に樽か木箱
    const side = rand() < 0.5 ? 1 : -1;
    const bp = new THREE.Vector3(side * (w / 2 + 0.6), 0, d / 2 - 0.6).applyMatrix4(HM);
    if (rand() < 0.5) {
      B.add(cyl(0.32, 0.32, 0.85, 14), wood, M(bp.x, VILLAGE_H + 0.42, bp.z));
      B.add(new THREE.TorusGeometry(0.33, 0.02, 6, 20), iron, M(bp.x, VILLAGE_H + 0.15, bp.z, Math.PI / 2, 0, 0));
      B.add(new THREE.TorusGeometry(0.33, 0.02, 6, 20), iron, M(bp.x, VILLAGE_H + 0.7, bp.z, Math.PI / 2, 0, 0));
      physics.addCircle(bp.x, bp.z, 0.35);
    } else {
      B.add(box(0.7, 0.6, 0.7), wood, M(bp.x, VILLAGE_H + 0.3, bp.z, 0, rand(), 0));
      B.add(box(0.5, 0.45, 0.5), wood, M(bp.x, VILLAGE_H + 0.82, bp.z, 0, rand(), 0));
      physics.addCircle(bp.x, bp.z, 0.45);
    }
  });

  // ================= 広場 =================
  B.add(new THREE.CircleGeometry(PLAZA_R, 72).rotateX(-Math.PI / 2), cobble, M(0, VILLAGE_H + 0.03, 0));
  const ring = (r0, r1, y0, y1, seg = 72) => new THREE.LatheGeometry([
    new THREE.Vector2(r0, y0), new THREE.Vector2(r1, y0), new THREE.Vector2(r1, y1), new THREE.Vector2(r0, y1), new THREE.Vector2(r0, y0),
  ], seg);
  B.add(ring(PLAZA_R - 0.1, PLAZA_R + 0.35, -0.05, 0.1), stone, M(0, VILLAGE_H, 0));
  // 道の石畳 (広場から少しだけ)

  // 井戸
  B.add(ring(1.0, 1.35, 0, 0.85, 32), stone, M(0, VILLAGE_H, 0));
  B.add(ring(0.95, 1.45, 0.85, 0.97, 32), stone, M(0, VILLAGE_H, 0));
  B.add(new THREE.CircleGeometry(1.0, 32).rotateX(-Math.PI / 2), waterDark, M(0, VILLAGE_H + 0.35, 0));
  for (const s of [-1, 1]) B.add(box(0.16, 2.2, 0.16), beam, M(s * 1.2, VILLAGE_H + 1.95, 0));
  B.add(cyl(0.07, 0.07, 2.7, 10), beam, M(0, VILLAGE_H + 2.55, 0, 0, 0, Math.PI / 2));
  B.add(box(0.05, 0.4, 0.05), iron, M(1.42, VILLAGE_H + 2.4, 0.0));
  {
    const th = 0.6, len = 1.05;
    for (const s of [1, -1]) {
      const off = len / 2 - 0.05;
      B.add(scaledBox(3.0, 0.08, len, 3.0 / 1.6, len / 1.6), tiles,
        M(0, VILLAGE_H + 3.05 - Math.sin(th) * off, s * Math.cos(th) * off, s * th, 0, 0), true);
    }
  }
  B.add(cyl(0.004, 0.004, 0.9, 4), iron, M(0, VILLAGE_H + 2.1, 0));
  B.add(cyl(0.18, 0.15, 0.3, 12), wood, M(0, VILLAGE_H + 1.5, 0));
  physics.addCircle(0, 0, 1.45);

  // 市場の屋台
  {
    const a = -0.95, r = 6.8, x = Math.cos(a) * r, z = Math.sin(a) * r, ry = Math.atan2(-x, -z);
    const SM = M(x, VILLAGE_H, z, 0, ry, 0);
    const add = (g, m, l, k) => B.add(g, m, SM.clone().multiply(l), k);
    add(box(2.6, 0.08, 1.1), wood, M(0, 0.9, 0));
    add(box(2.5, 0.8, 0.05), wood, M(0, 0.48, -0.5));
    for (const sx of [-1.2, 1.2]) for (const sz of [-0.5, 0.5]) add(box(0.09, 2.3, 0.09), beam, M(sx, 1.15, sz));
    add(scaledBox(2.9, 0.03, 1.6, 6, 1), awning, M(0, 2.25, 0.1, 0.25, 0, 0), true);
    for (let k = 0; k < 3; k++) {
      add(box(0.6, 0.22, 0.45), wood, M(-0.8 + k * 0.8, 1.05, 0.05));
      for (let f = 0; f < 9; f++) {
        add(new THREE.IcosahedronGeometry(0.07, 1), fruitMats[k], M(-0.8 + k * 0.8 + ((f % 3) - 1) * 0.16, 1.2, 0.05 + (Math.floor(f / 3) - 1) * 0.13));
      }
    }
    add(box(0.5, 0.5, 0.5), wood, M(1.6, 0.25, 0.2, 0, 0.3, 0));
    physics.addBox(x, z, 1.35, 0.65, ry);
  }

  // ベンチと街灯
  const benchAt = (a, r) => {
    const x = Math.cos(a) * r, z = Math.sin(a) * r, ry = Math.atan2(x, z);
    const BM = M(x, VILLAGE_H, z, 0, ry, 0);
    for (let i = 0; i < 3; i++) B.add(box(1.6, 0.05, 0.12), wood, BM.clone().multiply(M(0, 0.45, -0.15 + i * 0.15)));
    B.add(box(1.6, 0.25, 0.05), wood, BM.clone().multiply(M(0, 0.75, -0.25, -0.15, 0, 0)));
    for (const s of [-0.7, 0.7]) B.add(box(0.08, 0.45, 0.45), iron, BM.clone().multiply(M(s, 0.22, -0.02)));
    physics.addBox(x, z, 0.85, 0.3, ry);
  };
  benchAt(2.2, 8.2); benchAt(3.3, 8.2); benchAt(0.4, 8.2);
  const lampHeads = [];
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + 0.3, x = Math.cos(a) * (PLAZA_R + 0.8), z = Math.sin(a) * (PLAZA_R + 0.8);
    B.add(cyl(0.05, 0.08, 3.0, 10), iron, M(x, VILLAGE_H + 1.5, z));
    B.add(cyl(0.16, 0.16, 0.12, 10), iron, M(x, VILLAGE_H + 0.06, z));
    B.add(box(0.26, 0.34, 0.26), lampGlass, M(x, VILLAGE_H + 3.15, z));
    B.add(new THREE.ConeGeometry(0.24, 0.2, 4), iron, M(x, VILLAGE_H + 3.42, z, 0, Math.PI / 4, 0));
    lampHeads.push(new THREE.Vector3(x, VILLAGE_H + 3.15, z));
    physics.addCircle(x, z, 0.15);
  }

  // 道しるべ
  const signs = [];
  {
    const a = -0.25, x = Math.cos(a) * 11.2, z = Math.sin(a) * 11.2;
    B.add(box(0.14, 2.6, 0.14), beam, M(x, VILLAGE_H + 1.3, z));
    const dests = [
      ['古い塔', PATHS[0][PATHS[0].length - 1], 2.25],
      ['湖', [PIER.x, PIER.z], 1.9],
      ['風車', PATHS[2][PATHS[2].length - 1], 1.55],
    ];
    for (const [name, [tx, tz], y] of dests) {
      const dx = tx - x, dz = tz - z, dist = Math.round(Math.hypot(dx, dz) / 5) * 5;
      const ry = Math.atan2(-dz, dx); // ローカル +x を目的地へ
      const SM = M(x, VILLAGE_H + y, z, 0, ry, 0);
      B.add(box(1.5, 0.3, 0.05), wood, SM.clone().multiply(M(0.7, 0, 0)));
      const front = new THREE.MeshStandardMaterial({ map: TX.signTexture(`${name} ${dist}m →`), roughness: 0.8 });
      const back = new THREE.MeshStandardMaterial({ map: TX.signTexture(`← ${name} ${dist}m`), roughness: 0.8 });
      B.add(new THREE.PlaneGeometry(1.44, 0.26), front, SM.clone().multiply(M(0.7, 0, 0.03)), true);
      B.add(new THREE.PlaneGeometry(1.44, 0.26), back, SM.clone().multiply(M(0.7, 0, -0.03, 0, Math.PI, 0)), true);
      signs.push(name);
    }
    physics.addCircle(x, z, 0.2);
  }

  // ================= 風車 =================
  const wmY = WINDMILL_H;
  {
    const prof = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push(new THREE.Vector2(3.0 - 0.8 * t, t * 8.5)); }
    B.add(new THREE.LatheGeometry(prof, 32), stone, M(WINDMILL.x, wmY - 0.2, WINDMILL.z));
    B.add(ring(2.6, 3.0, 3.9, 4.1, 32), beam, M(WINDMILL.x, wmY, WINDMILL.z));
    const cap = [];
    for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; cap.push(new THREE.Vector2(2.45 * Math.cos(a) + 0.01, 2.2 * Math.sin(a))); }
    B.add(new THREE.LatheGeometry(cap, 24), slate, M(WINDMILL.x, wmY + 8.25, WINDMILL.z));
    // 扉と窓は村の方を向ける
    const fa = Math.atan2(-WINDMILL.x, -WINDMILL.z);
    const onTower = (g, m, y, r, a = 0) => {
      const ang = fa + a;
      B.add(g, m, M(WINDMILL.x + Math.sin(ang) * r, wmY + y, WINDMILL.z + Math.cos(ang) * r, 0, ang, 0));
    };
    onTower(box(1.1, 2.0, 0.12), shutterCols[0], 1.0, 2.98);
    onTower(box(1.35, 0.15, 0.25), stone, 2.08, 3.0);
    for (const [y, a] of [[5.2, 0.5], [6.6, -0.6], [2.6, 2.5], [5.8, 3.4]]) {
      const r = 3.0 - 0.8 * (y / 8.5);
      onTower(box(0.5, 0.7, 0.1), glass, y, r - 0.02, a);
      onTower(box(0.62, 0.08, 0.2), stone, y - 0.39, r, a);
    }
    physics.addCircle(WINDMILL.x, WINDMILL.z, 3.1);
    // 干し草
    for (const [ox, oz, rot] of [[5.5, -2, 0], [6.2, -0.4, 0.4], [-5, 2.5, 1.2]]) {
      const x = WINDMILL.x + ox, z = WINDMILL.z + oz;
      B.add(cyl(0.6, 0.6, 1.1, 18), hay, M(x, heightAt(x, z) + 0.55, z, 0, rot, Math.PI / 2));
      physics.addCircle(x, z, 0.65);
    }
  }
  // 羽根 (回転するので別グループ)
  const sails = new THREE.Group();
  {
    const fa = Math.atan2(-WINDMILL.x, -WINDMILL.z);
    const hub = new THREE.Group();
    hub.position.set(WINDMILL.x + Math.sin(fa) * 2.5, wmY + 8.8, WINDMILL.z + Math.cos(fa) * 2.5);
    hub.rotation.set(-0.12, fa, 0, 'YXZ');
    group.add(hub);
    hub.add(sails);
    const SB = new Batcher();
    SB.add(cyl(0.3, 0.35, 0.7, 12), beam, M(0, 0, -0.2, Math.PI / 2, 0, 0));
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2, R0 = M(0, 0, 0, 0, 0, a);
      SB.add(box(0.2, 7.0, 0.16), beam, R0.clone().multiply(M(0, 3.5, 0.15)));
      SB.add(box(1.4, 5.4, 0.02), cloth, R0.clone().multiply(M(0.78, 4.1, 0.2)));
      for (let j = 0; j <= 9; j++) SB.add(box(1.5, 0.05, 0.05), beam, R0.clone().multiply(M(0.75, 1.4 + j * 0.6, 0.24)));
      SB.add(box(0.05, 5.4, 0.05), beam, R0.clone().multiply(M(1.48, 4.1, 0.24)));
    }
    SB.build(sails);
  }

  // ================= 丘の上の古い塔 =================
  {
    const blockGeo = new THREE.BoxGeometry(0.92, 0.5, 0.62);
    const N = 24, RAD = 3.6, toVillage = Math.atan2(-HILL.x, -HILL.z);
    const list = [];
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2;
      let dA = Math.abs(((a - toVillage + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const top = Math.floor(4 + 15 * fbm3(Math.cos(a) * 1.2 + 5, Math.sin(a) * 1.2, 1, 3) ** 1.3);
      for (let c = 0; c < top; c++) {
        const door = dA < 0.4 && c >= 1 && c <= 4;
        const slit = (k % 6 === 2) && (c === 6 || c === 7);
        if (door || slit || (c > 2 && rand() < 0.06)) continue;
        const aa = a + (c % 2) * (Math.PI / N);
        list.push([aa, c]);
      }
      if (dA >= 0.4) physics.addCircle(HILL.x + Math.sin(a) * RAD, HILL.z + Math.cos(a) * RAD, 0.55);
    }
    const ruin = new THREE.InstancedMesh(blockGeo, rough, list.length + 40);
    const d = new THREE.Object3D();
    list.forEach(([a, c], i) => {
      d.position.set(HILL.x + Math.sin(a) * RAD, HILL_TOP + 0.2 + c * 0.5, HILL.z + Math.cos(a) * RAD);
      d.rotation.set((rand() - 0.5) * 0.04, a + (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.04);
      d.scale.set(0.95 + rand() * 0.1, 1, 1);
      d.updateMatrix();
      ruin.setMatrixAt(i, d.matrix);
    });
    // 崩れ落ちたブロック
    let n = list.length;
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI * 2, r = 4.5 + rand() * 4;
      const x = HILL.x + Math.sin(a) * r, z = HILL.z + Math.cos(a) * r;
      d.position.set(x, heightAt(x, z) + 0.15, z);
      d.rotation.set(rand() * 0.5, rand() * 6, rand() * 0.5);
      d.scale.setScalar(0.7 + rand() * 0.4);
      d.updateMatrix();
      ruin.setMatrixAt(n++, d.matrix);
      if (i % 3 === 0) physics.addCircle(x, z, 0.4);
    }
    ruin.castShadow = ruin.receiveShadow = true;
    group.add(ruin);
  }

  // ================= 桟橋 =================
  {
    const ry = Math.atan2(PIER.dx, PIER.dz), deck = PIER.deck;
    const at = (t, l) => [PIER.x + PIER.dx * t + PIER.dz * l, PIER.z + PIER.dz * t - PIER.dx * l];
    for (let t = 0.11; t < PIER.len; t += 0.24) {
      const [x, z] = at(t, 0);
      B.add(box(2.0, 0.07, 0.21), wood, M(x, deck - 0.035 + (rand() - 0.5) * 0.01, z, 0, ry + (rand() - 0.5) * 0.02, 0));
    }
    for (let t = 0.4; t <= PIER.len; t += 2.1) {
      for (const l of [-0.9, 0.9]) {
        const [x, z] = at(t, l), g = heightAt(x, z), hgt = deck - g + 0.5;
        B.add(cyl(0.11, 0.13, hgt, 10), beam, M(x, g - 0.3 + hgt / 2, z));
      }
    }
    for (const l of [-0.9, 0.9]) {
      const [x, z] = at(PIER.len / 2, l);
      B.add(box(0.12, 0.16, PIER.len), beam, M(x, deck - 0.15, z, 0, ry, 0));
    }
    // 先端の手すり
    for (const l of [-0.9, 0.9]) {
      const [x, z] = at(PIER.len - 0.1, l);
      B.add(cyl(0.05, 0.05, 1.0, 8), beam, M(x, deck + 0.5, z));
    }
    const [ex, ez] = at(PIER.len - 0.1, 0);
    B.add(box(1.9, 0.08, 0.08), beam, M(ex, deck + 0.95, ez, 0, ry, 0));
    const [cx, cz] = at(PIER.len / 2, 0);
    physics.addPlatform(cx, cz, 1.0, PIER.len / 2, ry, deck);
    physics.addBox(ex, ez, 1.0, 0.1, ry); // 先端から落ちない
  }

  // ボート
  const boat = new THREE.Group();
  {
    const L = 3.4, Wd = 1.2, D = 0.5, nL = 18, nS = 10, pos = [], idx = [];
    for (let i = 0; i <= nL; i++) {
      const t = i / nL, x = (t - 0.5) * L, bow = t > 0.6 ? ((t - 0.6) / 0.4) ** 1.6 : 0;
      const hw = (Wd / 2) * Math.sqrt(Math.max(0, 1 - bow)), sheer = D + 0.12 * (Math.abs(t - 0.45) * 2) ** 2;
      for (let j = 0; j <= nS; j++) { const a = j / nS * Math.PI; pos.push(x, sheer - Math.sin(a) * D * (1 - 0.4 * bow), Math.cos(a) * hw); }
    }
    for (let i = 0; i < nL; i++) for (let j = 0; j < nS; j++) { const a = i * (nS + 1) + j, b = a + nS + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const hull = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3f6f8a, roughness: 0.6, side: THREE.DoubleSide }));
    hull.castShadow = true;
    boat.add(hull);
    for (const x of [-0.6, 0.4]) {
      const th = new THREE.Mesh(box(0.25, 0.04, 1.1), wood); th.position.set(x, 0.38, 0); boat.add(th);
    }
    const t = PIER.len - 2.5;
    boat.position.set(PIER.x + PIER.dx * t + PIER.dz * 2.0, -0.18, PIER.z + PIER.dz * t - PIER.dx * 2.0);
    boat.rotation.y = Math.atan2(PIER.dx, PIER.dz) + Math.PI / 2 + 0.15;
    group.add(boat);
  }

  B.build(group);

  // ---- 煙 ----
  const smokeTex = TX.smoke();
  const puffs = [];
  chimneys.forEach((c, ci) => {
    for (let i = 0; i < (mobile ? 8 : 14); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xc8c2ba, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData = { phase: i / (mobile ? 8 : 14), c, ci };
      group.add(s);
      puffs.push(s);
    }
  });

  function update(t) {
    sails.rotation.z = -t * 0.55;
    boat.position.y = -0.18 + Math.sin(t * 1.1) * 0.04;
    boat.rotation.z = Math.sin(t * 0.8) * 0.03;
    for (const s of puffs) {
      const { phase, c, ci } = s.userData, p = (t * 0.07 + phase + ci * 0.13) % 1;
      s.position.set(c.x + p * 2.6 + Math.sin(t + phase * 20) * 0.15 * p, c.y + p * 3.6, c.z + p * 0.9);
      s.scale.setScalar(0.35 + p * 2.0);
      s.material.opacity = 0.32 * (1 - p) * Math.min(1, p * 8);
    }
  }

  const landmarks = [
    { name: '村', x: 0, z: 0 }, { name: '古い塔', x: HILL.x, z: HILL.z },
    { name: '風車', x: WINDMILL.x, z: WINDMILL.z }, { name: '湖', x: LAKE.x, z: LAKE.z },
  ];
  return { group, update, landmarks, lampHeads, signs };
}
