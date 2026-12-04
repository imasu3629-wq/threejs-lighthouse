import * as THREE from 'three';
import { mulberry32 } from './util.js';

// 上空を旋回する鳥の群れ
export function createBirds({ count = 8, cx = 0, cz = 0, y = 20, radius = 20, color = 0xeeeeea, seed = 5 }) {
  const group = new THREE.Group();
  const rand = mulberry32(seed);
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const wingMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.7), roughness: 0.7, side: THREE.DoubleSide });
  const s = new THREE.Shape();
  s.moveTo(0, -0.08); s.lineTo(0.55, -0.02); s.lineTo(0.95, -0.1); s.lineTo(0.5, 0.1); s.lineTo(0, 0.14);
  const wg = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
  const birds = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), body);
    torso.scale.set(1, 0.8, 2.6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), body);
    head.position.set(0, 0.04, 0.3);
    const wl = new THREE.Group(), wr = new THREE.Group();
    const ml = new THREE.Mesh(wg, wingMat), mr = new THREE.Mesh(wg, wingMat);
    mr.scale.x = -1;
    wl.add(ml); wr.add(mr);
    b.add(torso, head, wl, wr);
    b.userData = {
      wl, wr, r: radius * (0.5 + rand()), h: y + rand() * 8, sp: (0.1 + rand() * 0.1) * (rand() < 0.5 ? 1 : -1),
      ph: rand() * Math.PI * 2, fl: 5 + rand() * 3, ox: cx + (rand() - 0.5) * 10, oz: cz + (rand() - 0.5) * 10,
    };
    group.add(b);
    birds.push(b);
  }
  function update(t) {
    for (const b of birds) {
      const u = b.userData, a = u.ph + t * u.sp, sg = Math.sign(u.sp);
      b.position.set(u.ox + Math.cos(a) * u.r, u.h + Math.sin(t * 0.4 + u.ph) * 1.5, u.oz + Math.sin(a) * u.r);
      b.rotation.set(0, Math.atan2(-Math.sin(a) * sg, Math.cos(a) * sg), -sg * 0.35);
      const flap = Math.sin(t * 0.5 + u.ph) > 0.3 ? 0.12 : Math.sin(t * u.fl + u.ph) * 0.6;
      u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
    }
  }
  return { group, update };
}
