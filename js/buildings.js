import * as THREE from 'three';
import { DIR, PERP, FRONT_ANGLE, HOUSE, STAIR, H, corridorHeight, PATH_POINTS } from './layout.js';
import { makeWindow } from './parts.js';
import { tiled } from './textures.js';
import { mulberry32 } from './util.js';

function sh(m) { m.castShadow = true; m.receiveShadow = true; return m; }
const atAlong = (a, l = 0) => ({ x: DIR.x * a + PERP.x * l, z: DIR.z * a + PERP.z * l });

// 簡易ボート船体 (断面を並べた BufferGeometry)
function hullGeometry(L = 4, W = 1.4, D = 0.6) {
  const nL = 24, nS = 12, pos = [], idx = [], col = [];
  const white = new THREE.Color().setRGB(0.92, 0.9, 0.85, THREE.SRGBColorSpace);
  const blue = new THREE.Color().setRGB(0.12, 0.29, 0.42, THREE.SRGBColorSpace);
  const anti = new THREE.Color().setRGB(0.45, 0.12, 0.1, THREE.SRGBColorSpace);
  for (let i = 0; i <= nL; i++) {
    const t = i / nL, x = (t - 0.5) * L;
    const bow = t > 0.6 ? Math.pow((t - 0.6) / 0.4, 1.6) : 0;
    const halfW = (W / 2) * Math.sqrt(Math.max(0, 1 - bow)) * (t < 0.05 ? 0.85 + t * 3 : 1);
    const sheer = D + 0.15 * Math.pow(Math.abs(t - 0.45) * 2, 2);
    for (let j = 0; j <= nS; j++) {
      const s = j / nS, a = s * Math.PI;
      const y = sheer - Math.sin(a) * D * (1 - 0.4 * bow);
      pos.push(x, y, Math.cos(a) * halfW);
      // 舷側上部は青帯、喫水下は船底塗料
      const c = y > sheer - 0.14 ? blue : y < 0.3 ? anti : white;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < nL; i++) {
    for (let j = 0; j < nS; j++) {
      const a = i * (nS + 1) + j, b = a + nS + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createBuildings(T, heightAt, glowTex, smokeTex) {
  const group = new THREE.Group();
  const rand = mulberry32(99);
  const gr = tiled(T.granite, 1, 1);
  const graniteMat = new THREE.MeshStandardMaterial({ map: gr.map, bumpMap: gr.bump, bumpScale: 1.5, roughness: 0.9 });
  const st = tiled(T.stucco, 2, 1);
  const stuccoMat = new THREE.MeshStandardMaterial({ map: st.map, bumpMap: st.bump, bumpScale: 2, roughness: 0.95 });
  const sl = tiled(T.slate, 2, 2);
  const slateMat = new THREE.MeshStandardMaterial({ map: sl.map, bumpMap: sl.bump, bumpScale: 3, roughness: 0.75 });
  const br = tiled(T.brick, 1, 2);
  const brickMat = new THREE.MeshStandardMaterial({ map: br.map, bumpMap: br.bump, bumpScale: 2, roughness: 0.9 });
  const ir = tiled(T.iron, 1, 1);
  const ironMat = new THREE.MeshStandardMaterial({ map: ir.map, roughnessMap: ir.rough, roughness: 1, metalness: 0.6 });
  const wd = tiled(T.wood, 1, 1);
  const woodMat = new THREE.MeshStandardMaterial({ map: wd.map, bumpMap: wd.bump, bumpScale: 2, roughness: 0.9 });
  const pl = tiled(T.plank, 1, 1);
  const plankMat = new THREE.MeshStandardMaterial({ map: pl.map, bumpMap: pl.bump, bumpScale: 2, roughness: 0.9 });
  const paintBlue = new THREE.MeshStandardMaterial({ color: 0x24506e, roughness: 0.6 });
  const paintWhite = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.7 });
  const paintRed = new THREE.MeshStandardMaterial({ color: 0xa8261e, roughness: 0.6 });
  const winGlass = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffa24a, emissiveIntensity: 0.3, roughness: 0.15 });

  // ================= 管理人の家 =================
  const house = new THREE.Group();
  const baseY = heightAt(HOUSE.x, HOUSE.z) - 0.05;
  house.position.set(HOUSE.x, baseY, HOUSE.z);
  house.rotation.y = HOUSE.rotY;
  group.add(house);
  const SP = HOUSE.span, LN = HOUSE.len, WH = 2.1, RISE = 1.25;
  const plinth = sh(new THREE.Mesh(new THREE.BoxGeometry(SP + 0.2, 0.6, LN + 0.2), graniteMat));
  plinth.position.y = 0.0;
  const walls = sh(new THREE.Mesh(new THREE.BoxGeometry(SP, WH, LN), stuccoMat));
  walls.position.y = 0.3 + WH / 2;
  house.add(plinth, walls);
  // 切妻 (棟は z 方向。三角柱で妻壁と屋根裏を作る)
  const gableWalls = new THREE.Shape();
  gableWalls.moveTo(-SP / 2, 0); gableWalls.lineTo(SP / 2, 0); gableWalls.lineTo(0, RISE); gableWalls.closePath();
  const gw = new THREE.ExtrudeGeometry(gableWalls, { depth: LN, bevelEnabled: false });
  gw.translate(0, 0, -LN / 2);
  const gwMesh = sh(new THREE.Mesh(gw, stuccoMat));
  gwMesh.position.y = 0.3 + WH;
  house.add(gwMesh);
  const ov = 0.28, slopeLen = Math.hypot(SP / 2 + ov, RISE + ov * RISE / (SP / 2)), ang = Math.atan2(RISE, SP / 2);
  for (const s of [1, -1]) {
    const roof = sh(new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.09, LN + 0.5), slateMat));
    roof.rotation.z = -s * ang;
    roof.position.set(s * (SP / 4 + ov / 2), 0.3 + WH + RISE / 2 - ov * Math.tan(ang) / 2 + 0.07, 0);
    house.add(roof);
    const barge = sh(new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, 0.05), paintWhite));
    barge.rotation.z = -s * ang;
    for (const z of [LN / 2 + 0.25, -LN / 2 - 0.25]) {
      const b = barge.clone(); b.position.set(roof.position.x, roof.position.y - 0.04, z);
      house.add(b);
    }
    const gutter = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, LN + 0.5, 10, 1, true, 0, Math.PI), ironMat));
    gutter.rotation.x = Math.PI / 2;
    gutter.position.set(s * (SP / 2 + ov - 0.02), 0.3 + WH - ov * Math.tan(ang) + 0.02, 0);
    house.add(gutter);
  }
  const ridge = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, LN + 0.5, 10), brickMat));
  ridge.rotation.x = Math.PI / 2; ridge.position.y = 0.3 + WH + RISE + 0.07;
  house.add(ridge);
  // 煙突
  const chimney = sh(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 0.6), brickMat));
  chimney.position.set(0, 0.3 + WH + RISE + 0.3, -LN / 2 + 0.45);
  const cap = sh(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.72), graniteMat));
  cap.position.set(0, chimney.position.y + 0.84, chimney.position.z);
  house.add(chimney, cap);
  for (const x of [-0.1, 0.1]) {
    const pot = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 12), paintRed));
    pot.material = new THREE.MeshStandardMaterial({ color: 0x9b4a2a, roughness: 0.9 });
    pot.position.set(x, cap.position.y + 0.18, cap.position.z);
    house.add(pot);
  }
  // 扉 (+x 面)
  const door = sh(new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.85), paintBlue));
  door.position.set(SP / 2 + 0.02, 0.3 + 0.8, 0);
  const doorStep = sh(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.15, 1.1), graniteMat));
  doorStep.position.set(SP / 2 + 0.22, 0.25, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.35 }));
  knob.position.set(SP / 2 + 0.08, 1.05, 0.3);
  const canopy = sh(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 1.2), slateMat));
  canopy.position.set(SP / 2 + 0.25, 2.05, 0); canopy.rotation.z = -0.25;
  house.add(door, doorStep, knob, canopy);
  // 窓
  const addWin = (x, y, z, ry, ww = 0.6, wh = 0.75) => {
    const w = makeWindow({ w: ww, h: wh, depth: 0.16, stoneMat: paintWhite, glassMat: winGlass, frameMat: paintWhite });
    w.position.set(x, y, z); w.rotation.y = ry;
    house.add(w);
  };
  addWin(SP / 2 - 0.02, 1.4, 1.0, Math.PI / 2);
  addWin(SP / 2 - 0.02, 1.4, -1.0, Math.PI / 2);
  addWin(-SP / 2 + 0.02, 1.4, 0.8, -Math.PI / 2);
  addWin(-SP / 2 + 0.02, 1.4, -0.8, -Math.PI / 2);
  addWin(0, 1.4, LN / 2 - 0.02, 0);
  addWin(0, 2.72, LN / 2 - 0.02, 0, 0.4, 0.42);
  addWin(0, 1.4, -LN / 2 + 0.02, Math.PI);
  // 縦樋
  const down = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, WH + 0.3, 8), ironMat));
  down.position.set(SP / 2 + 0.2, 0.3 + WH / 2, LN / 2 + 0.05);
  house.add(down);
  const houseLight = new THREE.PointLight(0xffa050, 0, 6, 2);
  houseLight.position.set(SP / 2 + 0.6, 1.9, 0);
  house.add(houseLight);

  // ================= 石段 =================
  const nSteps = 18, run = (STAIR.end - STAIR.start) / nSteps;
  const stepGeo = new THREE.BoxGeometry(1.4, 0.7, run + 0.04);
  const steps = new THREE.InstancedMesh(stepGeo, graniteMat, nSteps);
  const d = new THREE.Object3D();
  for (let i = 0; i < nSteps; i++) {
    const a = STAIR.start + (i + 0.5) * run;
    const top = corridorHeight(STAIR.start + i * run) - (H - STAIR.bottom) / nSteps * 0.5;
    const p = atAlong(a);
    d.position.set(p.x, top - 0.35, p.z);
    d.rotation.set(0, FRONT_ANGLE, 0);
    d.updateMatrix();
    steps.setMatrixAt(i, d.matrix);
  }
  steps.castShadow = steps.receiveShadow = true;
  group.add(steps);
  // 手すり
  const railPts = [];
  for (let i = 0; i <= nSteps; i += 3) {
    const a = STAIR.start + i * run;
    const p = atAlong(a, -0.8);
    const y = corridorHeight(a);
    const post = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8), ironMat));
    post.position.set(p.x, y + 0.45, p.z);
    group.add(post);
    railPts.push(new THREE.Vector3(p.x, y + 0.92, p.z));
  }
  const rail = sh(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 40, 0.025, 6), ironMat));
  group.add(rail);

  // ================= 飛び石 =================
  const stoneGeo = new THREE.CylinderGeometry(1, 1.05, 0.12, 9);
  const stones = new THREE.InstancedMesh(stoneGeo, graniteMat, PATH_POINTS.length);
  PATH_POINTS.forEach((p, i) => {
    d.position.set(p.x, heightAt(p.x, p.z) + 0.02, p.z);
    d.rotation.set((rand() - 0.5) * 0.06, rand() * 6, (rand() - 0.5) * 0.06);
    d.scale.set(p.s * (0.45 + rand() * 0.15), 1, p.s * (0.38 + rand() * 0.15));
    d.updateMatrix();
    stones.setMatrixAt(i, d.matrix);
  });
  stones.receiveShadow = true;
  group.add(stones);

  // ================= 桟橋 =================
  const pierStart = STAIR.end - 0.2, pierEnd = 21, deckY = STAIR.bottom + 0.05;
  const nPl = Math.floor((pierEnd - pierStart) / 0.22);
  const planks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.06, 0.2), plankMat, nPl);
  for (let i = 0; i < nPl; i++) {
    const p = atAlong(pierStart + i * 0.22 + 0.11);
    d.position.set(p.x, deckY + (rand() - 0.5) * 0.012, p.z);
    d.rotation.set(0, FRONT_ANGLE + (rand() - 0.5) * 0.02, (rand() - 0.5) * 0.02);
    d.scale.set(1, 1, 1);
    d.updateMatrix();
    planks.setMatrixAt(i, d.matrix);
    planks.setColorAt(i, new THREE.Color().setScalar(0.75 + rand() * 0.45));
  }
  planks.castShadow = planks.receiveShadow = true;
  group.add(planks);
  const pileGeo = new THREE.CylinderGeometry(0.11, 0.13, 4.2, 10);
  for (let a = pierStart + 0.6; a <= pierEnd; a += 1.8) {
    for (const l of [-0.85, 0.85]) {
      const p = atAlong(a, l);
      const pile = sh(new THREE.Mesh(pileGeo, woodMat));
      pile.position.set(p.x, deckY + 0.3 - 2.1, p.z);
      pile.rotation.z = (rand() - 0.5) * 0.03;
      group.add(pile);
    }
    for (const l of [-0.9, 0.9]) {
      const beam = sh(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 1.8), woodMat));
      const pm = atAlong(a + 0.9, l);
      beam.position.set(pm.x, deckY - 0.12, pm.z);
      beam.rotation.y = FRONT_ANGLE;
      group.add(beam);
    }
  }
  // 係船柱とロープ
  const bollards = [];
  for (const a of [pierEnd - 0.4, pierStart + 3]) {
    for (const l of [0.75]) {
      const p = atAlong(a, l);
      const b = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.35, 12), ironMat));
      b.position.set(p.x, deckY + 0.2, p.z);
      const top = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.06, 12), ironMat));
      top.position.set(p.x, deckY + 0.4, p.z);
      group.add(b, top);
      bollards.push(new THREE.Vector3(p.x, deckY + 0.3, p.z));
    }
  }
  // 桟橋の先端の灯
  const pierLampPos = atAlong(pierEnd - 0.2, -0.75);
  const pierPost = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 8), ironMat));
  pierPost.position.set(pierLampPos.x, deckY + 0.8, pierLampPos.z);
  const pierLantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), new THREE.MeshStandardMaterial({ color: 0x331a0a, emissive: 0x30ff60, emissiveIntensity: 0.3 }));
  pierLantern.position.set(pierLampPos.x, deckY + 1.7, pierLampPos.z);
  group.add(pierPost, pierLantern);

  // ================= ボート =================
  const boat = new THREE.Group();
  const hull = sh(new THREE.Mesh(hullGeometry(4.2, 1.5, 0.65), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
  boat.add(hull);
  for (const x of [-0.9, 0.3]) {
    const thwart = sh(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 1.35), plankMat));
    thwart.position.set(x, 0.45, 0);
    boat.add(thwart);
  }
  const floorB = sh(new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.04, 0.8), plankMat));
  floorB.position.y = 0.08;
  boat.add(floorB);
  for (const s of [1, -1]) {
    const oar = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6), woodMat));
    oar.rotation.z = Math.PI / 2; oar.rotation.y = 0.08 * s;
    oar.position.set(-0.3, 0.52, 0.35 * s);
    boat.add(oar);
  }
  const boatPos = atAlong(pierEnd - 2.2, 2.0);
  boat.position.set(boatPos.x, -0.25, boatPos.z);
  boat.rotation.y = FRONT_ANGLE - Math.PI / 2;
  group.add(boat);
  // 係留ロープ
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 1 });
  const rope = new THREE.Mesh(new THREE.BufferGeometry(), ropeMat);
  group.add(rope);
  const bowLocal = new THREE.Vector3(2.0, 0.75, 0);

  // ================= ブイ =================
  const buoy = new THREE.Group();
  const bBody = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.9, 20), paintRed));
  const bBand = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.2, 20), paintWhite));
  bBand.position.y = 0.1;
  const bTop = sh(new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 16), paintRed));
  bTop.position.y = 0.9;
  const bCage = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 6, 16), ironMat);
  bCage.position.y = 1.4;
  const bLampMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2010, emissiveIntensity: 0 });
  const bLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), bLampMat);
  bLamp.position.y = 1.45;
  const bGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3020, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  bGlow.position.y = 1.45; bGlow.scale.setScalar(2.2);
  buoy.add(bBody, bBand, bTop, bCage, bLamp, bGlow);
  buoy.position.set(26, 0, 20);
  group.add(buoy);

  // ================= 小物 =================
  // ベンチ
  const bench = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const slat = sh(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.12), plankMat));
    slat.position.set(0, 0.45, -0.15 + i * 0.15);
    bench.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = sh(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.035), plankMat));
    back.position.set(0, 0.65 + i * 0.16, -0.25);
    back.rotation.x = -0.15;
    bench.add(back);
  }
  for (const x of [-0.65, 0.65]) {
    const leg = sh(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.42), ironMat));
    leg.position.set(x, 0.22, 0);
    const legB = sh(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), ironMat));
    legB.position.set(x, 0.65, -0.25);
    bench.add(leg, legB);
  }
  bench.position.set(4.2, heightAt(4.2, -3.2), -3.2);
  bench.rotation.y = Math.atan2(4.2, -3.2); // 海の方を向く
  group.add(bench);
  // 樽
  const barrelPts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    barrelPts.push(new THREE.Vector2(0.26 + 0.05 * Math.sin(t * Math.PI), t * 0.75));
  }
  const barrelGeo = new THREE.LatheGeometry(barrelPts, 20);
  for (const [x, z, tilt] of [[-3.0, 5.6, 0], [-2.55, 5.95, 0], [-3.3, 6.1, 1.4]]) {
    const b = new THREE.Group();
    const body = sh(new THREE.Mesh(barrelGeo, woodMat));
    b.add(body);
    for (const y of [0.12, 0.63]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.015, 6, 24), ironMat);
      hoop.rotation.x = Math.PI / 2; hoop.position.y = y;
      b.add(hoop);
    }
    const lid = sh(new THREE.Mesh(new THREE.CircleGeometry(0.27, 20), woodMat));
    lid.rotation.x = -Math.PI / 2; lid.position.y = 0.74;
    b.add(lid);
    b.position.set(x, heightAt(x, z) + (tilt ? 0.28 : 0), z);
    if (tilt) { b.rotation.z = Math.PI / 2; b.rotation.y = tilt; }
    group.add(b);
  }
  // 小道のランプ
  const lampPos = { x: 3.28, z: 6.54 };
  const ly = heightAt(lampPos.x, lampPos.z);
  const lpost = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 2.2, 10), ironMat));
  lpost.position.set(lampPos.x, ly + 1.1, lampPos.z);
  const lhead = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.28, 6), new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0xffb050, emissiveIntensity: 0.2 }));
  lhead.position.set(lampPos.x, ly + 2.3, lampPos.z);
  const lroof = sh(new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.16, 6), ironMat));
  lroof.position.set(lampPos.x, ly + 2.52, lampPos.z);
  const plight = new THREE.PointLight(0xffa050, 0, 7, 2);
  plight.position.set(lampPos.x, ly + 2.25, lampPos.z);
  group.add(lpost, lhead, lroof, plight);

  // ================= 煙 =================
  const smokeMat = new THREE.SpriteMaterial({ map: smokeTex, color: 0xb8b0a8, transparent: true, depthWrite: false, opacity: 0.5 });
  const puffs = [];
  const chimneyWorld = new THREE.Vector3();
  house.updateMatrixWorld(true);
  cap.getWorldPosition(chimneyWorld);
  chimneyWorld.y += 0.3;
  for (let i = 0; i < 24; i++) {
    const s = new THREE.Sprite(smokeMat.clone());
    s.userData.phase = i / 24;
    group.add(s);
    puffs.push(s);
  }

  // ================= 更新 =================
  const tmpV = new THREE.Vector3();
  function update(t, waveAt) {
    // ボート
    const bh = waveAt(boat.position.x, boat.position.z, t);
    boat.position.y = -0.3 + bh;
    boat.rotation.x = Math.sin(t * 0.9) * 0.04;
    boat.rotation.z = Math.sin(t * 0.7 + 1) * 0.03;
    // ロープ
    boat.updateMatrixWorld();
    tmpV.copy(bowLocal).applyMatrix4(boat.matrixWorld);
    const b0 = bollards[0];
    const mid = tmpV.clone().lerp(b0, 0.5); mid.y -= 0.35;
    rope.geometry.dispose();
    rope.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(b0, mid, tmpV.clone()), 16, 0.018, 5);
    // ブイ
    buoy.position.y = -0.35 + waveAt(buoy.position.x, buoy.position.z, t) * 1.3;
    buoy.rotation.x = Math.sin(t * 1.1) * 0.12;
    buoy.rotation.z = Math.cos(t * 0.8) * 0.1;
    const on = (t % 4) < 0.6 ? 1 : 0;
    bLampMat.emissiveIntensity = on * 4;
    bGlow.material.opacity = on * 0.9;
    // 煙
    for (const s of puffs) {
      const p = (t * 0.08 + s.userData.phase) % 1;
      s.position.set(chimneyWorld.x + p * 2.5 + Math.sin(t + s.userData.phase * 20) * 0.15 * p, chimneyWorld.y + p * 3.2, chimneyWorld.z + p * 0.8);
      s.scale.setScalar(0.3 + p * 1.8);
      s.material.opacity = 0.35 * (1 - p) * Math.min(1, p * 8);
    }
  }
  function setNight(n) {
    winGlass.emissiveIntensity = 0.15 + 2.2 * n;
    houseLight.intensity = 6 * n;
    plight.intensity = 10 * n;
    lhead.material.emissiveIntensity = 0.2 + 3 * n;
    pierLantern.material.emissiveIntensity = 0.3 + 3 * n;
  }
  return { group, update, setNight };
}
