import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { WORLD } from './layout.js';
import * as TX from './textures.js';

export function createEnvironment({ scene, renderer, mobile }) {
  const sky = new Sky();
  sky.scale.setScalar(5000);
  const su = sky.material.uniforms;
  su.turbidity.value = 6; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.85;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 36), THREE.MathUtils.degToRad(-140));
  su.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // 空の映り込み用の環境マップ
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky);
  scene.environment = pmrem.fromScene(envScene).texture;
  scene.add(sky);

  scene.fog = new THREE.FogExp2(0xb4c4d2, 0.0085);

  const hemi = new THREE.HemisphereLight(0xc4d8ff, 0x4a4632, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.0);
  sun.castShadow = true;
  const S = mobile ? 26 : 40;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 260 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  // 水面 (湖)。空の環境マップが映り込む
  const nrm = TX.waterNormals();
  nrm.repeat.set(WORLD / 6, WORLD / 6);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD, WORLD).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x1f4e5c, roughness: 0.04, metalness: 0.15, normalMap: nrm, normalScale: new THREE.Vector2(0.35, 0.35),
      transparent: true, opacity: 0.82, envMapIntensity: 1.2,
    }),
  );
  water.receiveShadow = true;
  scene.add(water);

  // 雲
  const cloudTex = TX.clouds();
  const clouds = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0.85 }),
  );
  clouds.position.y = 320;
  scene.add(clouds);

  // 影のカメラをプレイヤーに追従させる (テクセル単位で丸めてちらつきを抑える)
  const texel = (2 * S) / sun.shadow.mapSize.x;
  function follow(x, z, dt) {
    const sx = Math.round(x / texel) * texel, sz = Math.round(z / texel) * texel;
    sun.target.position.set(sx, 0, sz);
    sun.position.set(sx + sunDir.x * 120, sunDir.y * 120, sz + sunDir.z * 120);
    sun.target.updateMatrixWorld();
    nrm.offset.x += dt * 0.012; nrm.offset.y += dt * 0.007;
    clouds.rotation.y += dt * 0.002;
  }
  return { follow, sun };
}
