import * as THREE from 'three';
import { mulberry32 } from './util.js';

function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.08); s.lineTo(0.55, -0.02); s.lineTo(0.95, -0.1); s.lineTo(0.5, 0.1); s.lineTo(0, 0.14);
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
}

export function createBirds(count = 9) {
  const group = new THREE.Group();
  const rand = mulberry32(5);
  const white = new THREE.MeshStandardMaterial({ color: 0xf0f0ec, roughness: 0.7, side: THREE.DoubleSide });
  const grey = new THREE.MeshStandardMaterial({ color: 0x8c9196, roughness: 0.7, side: THREE.DoubleSide });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe2b33a, roughness: 0.5 });
  const wg = wingGeometry();
  const birds = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), white);
    body.scale.set(1, 0.8, 2.6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), white);
    head.position.set(0, 0.04, 0.3);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.1, 6), beakMat);
    beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.03, 0.42);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), white);
    tail.rotation.x = -Math.PI / 2; tail.position.z = -0.35; tail.scale.set(1, 1, 0.3);
    const wl = new THREE.Group(), wr = new THREE.Group();
    const ml = new THREE.Mesh(wg, grey), mr = new THREE.Mesh(wg, grey);
    mr.scale.x = -1;
    wl.add(ml); wr.add(mr);
    wl.position.x = 0.06; wr.position.x = -0.06;
    b.add(body, head, beak, tail, wl, wr);
    b.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    b.userData = {
      wl, wr, r: 9 + rand() * 18, h: 9 + rand() * 12, sp: (0.12 + rand() * 0.12) * (rand() < 0.5 ? 1 : -1),
      ph: rand() * Math.PI * 2, fl: 5 + rand() * 3, cx: (rand() - 0.5) * 8, cz: (rand() - 0.5) * 8,
    };
    group.add(b);
    birds.push(b);
  }
  function update(t) {
    for (const b of birds) {
      const u = b.userData, a = u.ph + t * u.sp;
      b.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(t * 0.4 + u.ph) * 1.2, u.cz + Math.sin(a) * u.r);
      const dx = -Math.sin(a) * Math.sign(u.sp), dz = Math.cos(a) * Math.sign(u.sp);
      b.rotation.set(0, Math.atan2(dx, dz), -Math.sign(u.sp) * 0.35);
      const glide = Math.sin(t * 0.5 + u.ph) > 0.3;
      const flap = glide ? 0.12 : Math.sin(t * u.fl + u.ph) * 0.6;
      u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
    }
  }
  return { group, update };
}
