import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as TX from './textures.js';
import { createTerrain } from './terrain.js';
import { createEnvironment } from './environment.js';
import { createLighthouse } from './lighthouse.js';
import { createBuildings } from './buildings.js';
import { createBirds } from './birds.js';

const loadingEl = document.getElementById('loading');
const tick = (msg) => { loadingEl.textContent = msg; return new Promise((r) => setTimeout(r, 30)); };

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 20000);
camera.position.set(27, 11, 31);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 8, 0);
controls.enableDamping = true;
controls.minDistance = 6; controls.maxDistance = 90;
controls.maxPolarAngle = Math.PI * 0.52;

// ---- テクスチャ ----
await tick('テクスチャを生成中 (1/3) 塔...');
const T = {};
T.tower = TX.makeTowerTex();
await tick('テクスチャを生成中 (2/3) 素材...');
T.granite = TX.makeGraniteTex();
T.wood = TX.makeWoodTex(5);
T.plank = TX.makeWoodTex(1);
T.slate = TX.makeSlateTex();
T.copper = TX.makeCopperTex();
T.brick = TX.makeBrickTex();
T.stucco = TX.makeStuccoTex();
T.iron = TX.makeIronTex();
T.rock = TX.makeRockBump();
await tick('テクスチャを生成中 (3/3) 海...');
T.waterNormals = TX.makeWaterNormals();

await tick('島を生成中...');
const terrain = createTerrain(T);
scene.add(terrain.group);

await tick('建物を組み立て中...');
const glowTex = TX.makeGlowTexture();
const smokeTex = TX.makeSmokeTexture();
const lighthouse = createLighthouse(T, glowTex);
scene.add(lighthouse.group);
const buildings = createBuildings(T, terrain.heightAt, glowTex, smokeTex);
scene.add(buildings.group);
const birds = createBirds(9);
scene.add(birds.group);

// 浮遊物用の波高 (Water シェーダの見た目に合わせた近似)
const waveAt = (x, z, t) => Math.sin(x * 0.35 + t * 1.1) * 0.12 + Math.cos(z * 0.28 + t * 0.85) * 0.1 + Math.sin((x + z) * 0.6 + t * 1.7) * 0.04;

const env = createEnvironment({ scene, renderer, T });
function applyTime(el, opts) {
  env.setTime(el, opts);
  lighthouse.setNight(env.state.night);
  buildings.setNight(env.state.night);
}
applyTime(4);

// ---- ポストプロセス ----
const rt = new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.55, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---- UI ----
const timeEl = document.getElementById('time');
let envTimer = 0;
timeEl.addEventListener('input', () => {
  applyTime(parseFloat(timeEl.value), { env: false });
  clearTimeout(envTimer);
  envTimer = setTimeout(() => env.updateEnvMap(), 150);
});
document.getElementById('bloom').addEventListener('change', (e) => { bloom.enabled = e.target.checked; });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  terrain.update(t);
  env.update(dt);
  lighthouse.update(t, camera);
  buildings.update(t, waveAt);
  birds.update(t);
  controls.update();
  composer.render();
  requestAnimationFrame(frame);
}
frame();
loadingEl.style.opacity = 0;
setTimeout(() => loadingEl.remove(), 700);
window.__ready = true;
