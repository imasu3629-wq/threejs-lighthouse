import * as THREE from 'three';
import { H, FRONT_ANGLE } from './layout.js';
import { makeWindow } from './parts.js';
import { tiled } from './textures.js';

const Y0 = 0.55, Y1 = 11.6, TH = Y1 - Y0; // 塔の下端 / 上端
const YG = 11.78; // 回廊の床面
export const towerR = (y) => 1.3 + 0.7 * Math.pow(1 - (y - Y0) / TH, 1.1);
const slopeAt = (y) => Math.atan((towerR(y - 0.1) - towerR(y + 0.1)) / 0.2);

function shadowed(m) { m.castShadow = true; m.receiveShadow = true; return m; }

export function createLighthouse(T, glowTex) {
  const root = new THREE.Group();
  root.position.set(0, H, 0);

  // ---- マテリアル ----
  const towerMat = new THREE.MeshStandardMaterial({ map: T.tower.map, bumpMap: T.tower.bump, bumpScale: 1.5, roughnessMap: T.tower.rough, roughness: 1 });
  const gr = tiled(T.granite, 3, 1);
  const graniteMat = new THREE.MeshStandardMaterial({ map: gr.map, bumpMap: gr.bump, bumpScale: 1.5, roughness: 0.9 });
  const ironTex = tiled(T.iron, 2, 2);
  const ironMat = new THREE.MeshStandardMaterial({ map: ironTex.map, bumpMap: ironTex.bump, bumpScale: 1, roughnessMap: ironTex.rough, roughness: 1, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.35 });
  const cp = tiled(T.copper, 1, 1);
  const copperMat = new THREE.MeshStandardMaterial({ map: cp.map, bumpMap: cp.bump, bumpScale: 2, roughnessMap: cp.rough, roughness: 1, metalness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe6ea, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xdff2f2, roughness: 0.05, transparent: true, opacity: 0.4, envMapIntensity: 2 });
  const winGlass = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb04d, emissiveIntensity: 1.2, roughness: 0.2 });
  const doorTex = tiled(T.wood, 1, 1);
  const doorMat = new THREE.MeshStandardMaterial({ map: doorTex.map, bumpMap: doorTex.bump, bumpScale: 2, roughness: 0.9 });

  // ---- 基礎 ----
  const p1 = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.85, 0.3, 48), graniteMat));
  p1.position.y = 0.15;
  const p2 = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.45, 0.25, 48), graniteMat));
  p2.position.y = 0.425;
  const step = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.15, 0.6), graniteMat));
  step.position.set(Math.sin(FRONT_ANGLE) * 3.05, 0.075, Math.cos(FRONT_ANGLE) * 3.05);
  step.rotation.y = FRONT_ANGLE;
  root.add(p1, p2, step);

  // ---- 塔身 ----
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const y = Y0 + (i / 60) * TH;
    pts.push(new THREE.Vector2(towerR(y), y));
  }
  const tower = shadowed(new THREE.Mesh(new THREE.LatheGeometry(pts, 72), towerMat));
  root.add(tower);

  const ring = (y, dr, h) => {
    const r = towerR(y);
    const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r + dr, r + dr + 0.02, h, 64), graniteMat));
    m.position.y = y;
    root.add(m);
  };
  ring(1.85, 0.06, 0.12);
  ring(11.1, 0.07, 0.14);

  // 壁面配置ヘルパー
  const onWall = (obj, a, y, off = 0) => {
    const r = towerR(y) + off;
    obj.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    obj.rotation.order = 'YXZ';
    obj.rotation.y = a;
    obj.rotation.x = -slopeAt(y);
    root.add(obj);
  };

  // ---- 扉 ----
  const doorY = Y0 + 1.05;
  const doorGroup = new THREE.Group();
  const door = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), doorMat));
  door.position.set(0, 0, 0.05);
  doorGroup.add(door);
  for (const y of [-0.7, 0.7]) {
    const strap = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 0.03), ironMat));
    strap.position.set(0, y, 0.11);
    doorGroup.add(strap);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 16), brassMat);
  handle.position.set(0.32, -0.05, 0.12);
  doorGroup.add(handle);
  const jamb = (x) => {
    const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.4, 0.4), graniteMat));
    m.position.set(x, 0.1, 0.0);
    doorGroup.add(m);
  };
  jamb(-0.62); jamb(0.62);
  const lintel = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 0.45), graniteMat));
  lintel.position.set(0, 1.3, 0.02);
  doorGroup.add(lintel);
  onWall(doorGroup, FRONT_ANGLE, doorY, 0.0);

  // 銘板
  const plaque = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.03), brassMat));
  onWall(plaque, FRONT_ANGLE + 0.45, 1.9, 0.01);

  // ---- 窓 (螺旋階段に沿って) ----
  const winMats = [];
  const winAngles = [0.9, -0.9, 2.4, -2.4], winHeights = [3.0, 5.2, 7.4, 9.6];
  for (let i = 0; i < 4; i++) {
    const wg = makeWindow({ w: 0.46, h: 0.85, stoneMat: graniteMat, glassMat: winGlass, frameMat: ironMat });
    onWall(wg, FRONT_ANGLE + winAngles[i], winHeights[i], -0.02);
  }
  winMats.push(winGlass);

  // 鉄のアンカープレート
  for (let k = 0; k < 4; k++) {
    for (const y of [5.0, 9.0]) {
      const g = new THREE.Group();
      const a1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.04), ironMat);
      const a2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.04), ironMat);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), ironMat);
      c.rotation.x = Math.PI / 2;
      g.add(a1, a2, c);
      g.rotation.z = Math.PI / 4;
      const wrap = new THREE.Group(); wrap.add(g);
      onWall(wrap, FRONT_ANGLE + k * Math.PI / 2 + 0.4, y, 0.02);
    }
  }

  // ---- 回廊 ----
  const corbelGeo = new THREE.BoxGeometry(0.2, 0.42, 0.62);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const c = shadowed(new THREE.Mesh(corbelGeo, graniteMat));
    c.position.set(Math.sin(a) * 1.62, 11.3, Math.cos(a) * 1.62);
    c.rotation.y = a;
    root.add(c);
  }
  const chamfer = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.45, 0.2, 48), graniteMat));
  chamfer.position.y = YG - 0.32;
  const floor = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.22, 48), graniteMat));
  floor.position.y = YG - 0.11;
  root.add(chamfer, floor);

  const railTop = shadowed(new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.04, 8, 64), ironMat));
  railTop.rotation.x = Math.PI / 2; railTop.position.y = YG + 1.0;
  const railMid = shadowed(new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.025, 8, 64), ironMat));
  railMid.rotation.x = Math.PI / 2; railMid.position.y = YG + 0.5;
  const kick = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.02, 2.02, 0.12, 48, 1, true), ironMat));
  kick.position.y = YG + 0.06; kick.material = ironMat.clone(); kick.material.side = THREE.DoubleSide;
  root.add(railTop, railMid, kick);
  const balGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.0, 5);
  const bal = new THREE.InstancedMesh(balGeo, ironMat, 48);
  const d = new THREE.Object3D();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    d.position.set(Math.sin(a) * 2.02, YG + 0.5, Math.cos(a) * 2.02);
    d.updateMatrix();
    bal.setMatrixAt(i, d.matrix);
  }
  bal.castShadow = true;
  root.add(bal);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const post = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.04, 8), ironMat));
    post.position.set(Math.sin(a) * 2.02, YG + 0.52, Math.cos(a) * 2.02);
    const ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), ironMat));
    ball.position.set(post.position.x, YG + 1.07, post.position.z);
    root.add(post, ball);
  }

  // ---- ランタン室 ----
  const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.45, 0.72, 12), ironMat));
  base.position.y = YG + 0.36;
  const baseCap = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.4, 0.1, 12), ironMat));
  baseCap.position.y = YG + 0.77;
  root.add(base, baseCap);
  const YB = YG + 0.82, GH = 1.7, YT = YB + GH;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, GH, 12, 1, true), glassMat);
  glass.position.y = YB + GH / 2;
  glass.renderOrder = 2;
  root.add(glass);
  const barGeo = new THREE.BoxGeometry(0.06, GH, 0.06);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const bar = shadowed(new THREE.Mesh(barGeo, ironMat));
    bar.position.set(Math.sin(a) * 1.25, YB + GH / 2, Math.cos(a) * 1.25);
    bar.rotation.y = a;
    root.add(bar);
  }
  for (const y of [YB + 0.02, YB + GH * 0.5, YT - 0.02]) {
    const r = shadowed(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.03, 6, 12), ironMat));
    r.rotation.x = Math.PI / 2; r.position.y = y;
    root.add(r);
  }
  const topRing = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.16, 12), copperMat));
  topRing.position.y = YT + 0.08;
  root.add(topRing);

  // 床・台座
  const lfloor = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.06, 12), ironMat));
  lfloor.position.y = YG + 0.75;
  const pedestal = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.6, 24), ironMat));
  pedestal.position.y = YG + 1.05;
  const pedRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 8, 24), brassMat);
  pedRing.rotation.x = Math.PI / 2; pedRing.position.y = YG + 1.35;
  root.add(lfloor, pedestal, pedRing);

  // ---- フレネルレンズ (回転) ----
  const optic = new THREE.Group();
  optic.position.y = YG + 1.88;
  root.add(optic);
  for (const s of [1, -1]) {
    const panel = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 14), lensMat);
    core.scale.set(0.5, 1, 1);
    panel.add(core);
    for (const R of [0.34, 0.42, 0.5]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(R, 0.02, 6, 32), lensMat);
      t.rotation.y = Math.PI / 2;
      panel.add(t);
    }
    panel.position.x = 0.58 * s;
    optic.add(panel);
  }
  for (let k = 0; k < 6; k++) {
    for (const sgn of [1, -1]) {
      const r = 0.62 * Math.cos((k / 7) * 1.2);
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 6, 40), lensMat);
      t.rotation.x = Math.PI / 2;
      t.position.y = sgn * (0.52 + k * 0.06);
      optic.add(t);
    }
  }
  const lensBarGeo = new THREE.CylinderGeometry(0.015, 0.015, 1.25, 6);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const b = new THREE.Mesh(lensBarGeo, brassMat);
    b.position.set(Math.cos(a) * 0.63, 0, Math.sin(a) * 0.63);
    optic.add(b);
  }
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5, 3.2) }));
  optic.add(bulb);

  // ---- 光線 ----
  const beamUniforms = { uColor: { value: new THREE.Color(1, 0.9, 0.62) }, uIntensity: { value: 0.1 } };
  const beamMat = new THREE.ShaderMaterial({
    uniforms: beamUniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vAlong;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vAlong = position.x/140.0; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uIntensity; varying vec3 vN; varying vec3 vV; varying float vAlong;
      void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float edge = pow(f, 1.6);
        float fall = pow(clamp(1.0-vAlong,0.0,1.0), 1.7) * smoothstep(0.0, 0.03, vAlong);
        float k = edge*fall*uIntensity; gl_FragColor = vec4(uColor, k); }`,
  });
  const beamGeo = new THREE.ConeGeometry(9, 140, 40, 1, true);
  beamGeo.translate(0, -70, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beam1 = new THREE.Mesh(beamGeo, beamMat);
  const beam2 = new THREE.Mesh(beamGeo, beamMat);
  beam2.rotation.y = Math.PI;
  beam1.renderOrder = beam2.renderOrder = 3;
  optic.add(beam1, beam2);

  const spots = [];
  for (const s of [1, -1]) {
    const sp = new THREE.SpotLight(0xffe9a0, 0, 120, 0.12, 0.6, 2);
    const tg = new THREE.Object3D();
    tg.position.set(30 * s, 0, 0);
    optic.add(sp, tg);
    sp.target = tg;
    spots.push(sp);
  }
  const lamp = new THREE.PointLight(0xffd070, 20, 14, 2);
  lamp.position.y = optic.position.y;
  root.add(lamp);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe6a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  glow.scale.setScalar(6);
  glow.position.y = optic.position.y;
  root.add(glow);

  // ---- 銅ドーム ----
  const dome = [];
  const R = 1.55, Hd = 1.15;
  for (let i = 0; i <= 24; i++) {
    const ph = (i / 24) * (Math.PI / 2) * 0.93;
    dome.push(new THREE.Vector2(R * Math.cos(ph), Hd * Math.pow(Math.sin(ph), 0.9)));
  }
  dome.push(new THREE.Vector2(0.1, Hd + 0.02), new THREE.Vector2(0.09, Hd + 0.12));
  const domeMesh = shadowed(new THREE.Mesh(new THREE.LatheGeometry(dome, 48), copperMat));
  domeMesh.position.y = YT + 0.16;
  root.add(domeMesh);
  const eave = shadowed(new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.05, 8, 64), copperMat));
  eave.rotation.x = Math.PI / 2; eave.position.y = YT + 0.17;
  root.add(eave);
  const topY = YT + 0.16 + Hd + 0.12;
  const vent = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), copperMat));
  vent.position.y = topY + 0.1;
  const rod = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.3, 8), ironMat));
  rod.position.y = topY + 0.7;
  const rodTip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.15, 8), brassMat);
  rodTip.position.y = topY + 1.42;
  root.add(vent, rod, rodTip);

  // 風見
  const vane = new THREE.Group();
  vane.position.y = topY + 1.0;
  const arrow = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.02), ironMat));
  const head = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 8), ironMat));
  head.rotation.z = -Math.PI / 2; head.position.x = 0.4;
  const tail = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.01), ironMat));
  tail.position.x = -0.38;
  vane.add(arrow, head, tail);
  root.add(vane);
  const cardinal = new THREE.Group();
  cardinal.position.y = topY + 0.75;
  for (const a of [0, Math.PI / 2]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 6), ironMat);
    bar.rotation.z = Math.PI / 2; bar.rotation.y = a;
    cardinal.add(bar);
  }
  root.add(cardinal);

  // ---- 更新 ----
  const toCam = new THREE.Vector3(), lensWorld = new THREE.Vector3(), b1 = new THREE.Vector3();
  function update(t, camera) {
    const rot = t * 0.9;
    optic.rotation.y = rot;
    vane.rotation.y = Math.sin(t * 0.3) * 0.8 + t * 0.05;
    optic.getWorldPosition(lensWorld);
    toCam.copy(camera.position).sub(lensWorld).normalize();
    b1.set(Math.cos(rot), 0, -Math.sin(rot));
    const f = Math.max(0, Math.abs(b1.dot(toCam)));
    const flash = Math.pow(f, 24);
    glow.material.opacity = 0.3 + 0.7 * flash;
    glow.scale.setScalar(5 + 9 * flash);
    bulb.scale.setScalar(1 + Math.sin(t * 6) * 0.03);
  }

  function setNight(n) {
    winGlass.emissiveIntensity = 0.3 + 2.2 * n;
    beamUniforms.uIntensity.value = 0.06 + 0.5 * n;
    for (const s of spots) s.intensity = 700 * n;
    lamp.intensity = 8 + 40 * n;
  }

  return { group: root, update, setNight };
}
