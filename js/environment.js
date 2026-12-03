import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { smoothstep, mix, mulberry32 } from './util.js';
import { makeCloudTexture } from './textures.js';

const SUN_XZ = new THREE.Vector2(-0.97, -0.25).normalize();

export function createEnvironment({ scene, renderer, T }) {
  const sky = new Sky();
  sky.scale.setScalar(10000);
  const su = sky.material.uniforms;
  su.turbidity.value = 5; su.rayleigh.value = 2.2; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.9;
  scene.add(sky);

  scene.fog = new THREE.FogExp2(0x8a7a80, 0.0006);

  // ライト
  const sun = new THREE.DirectionalLight(0xffc890, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 24, bottom: -14, near: 1, far: 200 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
  sun.target.position.set(0, 6, 0);
  scene.add(sun, sun.target);
  const moon = new THREE.DirectionalLight(0x8ca8ff, 0);
  moon.position.set(30, 40, -30);
  scene.add(moon);
  const hemi = new THREE.HemisphereLight(0x9bb4ff, 0x2a2a28, 0.35);
  scene.add(hemi);

  // 海
  const water = new Water(new THREE.PlaneGeometry(10000, 10000), {
    textureWidth: 512, textureHeight: 512, waterNormals: T.waterNormals,
    sunDirection: new THREE.Vector3(), sunColor: 0xffd9a8, waterColor: 0x0a2a3a,
    distortionScale: 2.5, fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 3.0;
  scene.add(water);

  // 雲
  const cloudMat = new THREE.MeshBasicMaterial({
    map: makeCloudTexture(SUN_XZ.x, SUN_XZ.y), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), cloudMat);
  clouds.rotation.x = -Math.PI / 2; clouds.position.y = 900;
  scene.add(clouds);

  // 星
  const rand = mulberry32(77), n = 1800, sp = new Float32Array(n * 3), sc = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = rand() * Math.PI * 2, ph = Math.acos(rand() * 0.98 + 0.02);
    sp[i * 3] = 4500 * Math.sin(ph) * Math.cos(th); sp[i * 3 + 1] = 4500 * Math.cos(ph); sp[i * 3 + 2] = 4500 * Math.sin(ph) * Math.sin(th);
    const b = 0.4 + rand() * 0.6, tint = rand();
    sc[i * 3] = b * (0.85 + 0.15 * tint); sc[i * 3 + 1] = b * 0.9; sc[i * 3 + 2] = b * (1 - 0.15 * tint);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const starMat = new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false });
  const stars = new THREE.Points(sg, starMat);
  scene.add(stars);

  // 環境マップ (Sky から PMREM)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  let envRT = null;
  function updateEnvMap() {
    if (envRT) envRT.dispose();
    envScene.add(sky);
    envRT = pmrem.fromScene(envScene);
    scene.add(sky);
    scene.environment = envRT.texture;
  }

  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3();
  const state = { elevation: 4, night: 0 };

  function setTime(el, { env = true } = {}) {
    state.elevation = el;
    const phi = THREE.MathUtils.degToRad(90 - el), theta = Math.atan2(SUN_XZ.x, SUN_XZ.y);
    sunDir.setFromSphericalCoords(1, phi, theta);
    su.sunPosition.value.copy(sunDir);
    sun.position.copy(sunDir).multiplyScalar(80).add(sun.target.position);
    const dayT = smoothstep(0, 25, el);
    sun.color.setRGB(1, mix(0.62, 0.93, dayT), mix(0.35, 0.82, dayT));
    sun.intensity = 3.2 * smoothstep(-1, 5, el);
    moon.intensity = 0.5 * (1 - smoothstep(-3, 3, el));
    moonDir.set(-sunDir.x, 0.6, -sunDir.z).normalize();
    moon.position.copy(moonDir).multiplyScalar(60);
    hemi.intensity = 0.15 + 0.45 * smoothstep(-6, 10, el);
    renderer.toneMappingExposure = mix(0.9, 0.45, smoothstep(-8, 10, el));
    state.night = 1 - smoothstep(-6, 2, el);

    const wu = water.material.uniforms;
    wu.sunDirection.value.copy(el > -1 ? sunDir : moonDir).normalize();
    wu.sunColor.value.set(el > -1 ? 0xffd9a8 : 0x8ca8ff);
    starMat.opacity = smoothstep(2, -8, el) * 0.9;
    stars.visible = starMat.opacity > 0.01;
    const cc = mix(0.05, 1, smoothstep(-8, 3, el));
    cloudMat.color.setRGB(cc, cc * 1.02, cc * 1.1);

    const fogCol = new THREE.Color().setRGB(0.015, 0.025, 0.05)
      .lerp(new THREE.Color(0.6, 0.42, 0.38), smoothstep(-8, 2, el))
      .lerp(new THREE.Color(0.6, 0.72, 0.88), smoothstep(6, 25, el));
    scene.fog.color.copy(fogCol);
    if (env) updateEnvMap();
  }

  function update(dt) {
    water.material.uniforms.time.value += dt * 0.8;
  }

  return { setTime, update, state, water, sun, sunDir, updateEnvMap };
}
