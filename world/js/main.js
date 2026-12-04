import * as THREE from 'three';
import { isTouchDevice } from './util.js';
import { BOUND } from './layout.js';
import * as TX from './textures.js';
import { createTerrain, heightAt } from './terrain.js';
import { createNature, createGrass } from './nature.js';
import { createVillage } from './village.js';
import { createEnvironment } from './environment.js';
import { createBirds } from './birds.js';
import { Physics } from './physics.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { createMinimap } from './hud.js';
import { LAKE, HILL } from './layout.js';

const mobile = isTouchDevice();
document.body.classList.toggle('touch', mobile);
const loadingText = document.getElementById('loading-text');
const step = (msg) => { loadingText.textContent = msg; return new Promise((r) => setTimeout(r, 20)); };

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.6;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 3000);
camera.rotation.order = 'YXZ';
const uniforms = { uTime: { value: 0 } };

await step('地形を生成中...');
const T = { ground: TX.groundDetail() };
const terrain = createTerrain(T, { segments: mobile ? 200 : 256 });
scene.add(terrain.mesh);
const physics = new Physics(heightAt, { bound: BOUND });

await step('森を育てています...');
const nature = createNature({ physics, mobile, uniforms });
scene.add(nature.group);
const grass = createGrass({ heightTex: terrain.heightTex, segments: terrain.segments, mobile, uniforms });
scene.add(grass.mesh);

await step('村を建てています...');
const village = createVillage({ physics, mobile });
scene.add(village.group);

await step('空と水を準備中...');
const env = createEnvironment({ scene, renderer, mobile });
const gulls = createBirds({ count: mobile ? 5 : 8, cx: LAKE.x, cz: LAKE.z, y: 16, radius: 18 });
const crows = createBirds({ count: 5, cx: HILL.x, cz: HILL.z, y: 32, radius: 12, color: 0x2a2a2e, seed: 9 });
scene.add(gulls.group, crows.group);

// 広場の南側から村の中心を向いてスタート
const player = new Player(physics, { x: 2, z: 7.5, yaw: 0.25 });
const input = new Input(renderer.domElement, { touch: mobile });
const drawMap = createMinimap(document.getElementById('minimap'), terrain.minimap, terrain.minimapExtent, village.landmarks);

// ---- 開始 / 一時停止 ----
const startEl = document.getElementById('start');
document.getElementById('start-hint').textContent = mobile
  ? '左下をドラッグで移動、右側をドラッグで見回し。タップで開始'
  : 'WASD / 矢印で移動、マウスで見回し、Shift でダッシュ、Space でジャンプ。クリックで開始';
startEl.addEventListener('click', () => {
  input.enabled = true;
  startEl.classList.add('hidden');
  if (!mobile && renderer.domElement.requestPointerLock) {
    try { const p = renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ドラッグ操作で代用 */ }
  }
});
renderer.domElement.addEventListener('click', () => {
  if (!mobile && input.enabled && document.pointerLockElement !== renderer.domElement) {
    try { const p = renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ }
  }
});
document.addEventListener('pointerlockchange', () => {
  if (!mobile && document.pointerLockElement !== renderer.domElement && input.enabled) {
    input.enabled = false;
    startEl.querySelector('h1').textContent = '一時停止中';
    startEl.classList.remove('hidden');
  }
});
// スマホのスクロールやピンチを止める
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---- ループ ----
const clock = new THREE.Clock();
const eye = { x: 0, y: 0, z: 0 };
const fpsEl = document.getElementById('fps');
let fpsT = 0, fpsN = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  uniforms.uTime.value = t;
  // 長いフレームでもすり抜けないよう分割
  const inp = input.read();
  const sub = Math.ceil(dt / 0.017);
  for (let i = 0; i < sub; i++) player.update(dt / sub, i === 0 ? inp : { ...inp, jump: false, lookX: 0, lookY: 0 });
  player.eyePosition(eye);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  grass.setCenter(player.x, player.z);
  env.follow(player.x, player.z, dt);
  village.update(t);
  gulls.update(t); crows.update(t);
  drawMap(player);
  renderer.render(scene, camera);
  fpsN++; fpsT += dt;
  if (fpsT > 1) { fpsEl.textContent = `${Math.round(fpsN / fpsT)} fps`; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
frame();
document.getElementById('loading').classList.add('hidden');
window.__world = { player, physics, nature: nature.counts, grass: grass.count };
window.__ready = true;
