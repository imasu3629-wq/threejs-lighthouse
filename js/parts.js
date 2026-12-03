import * as THREE from 'three';

// +Z 方向が外向き。原点は壁面の中心。
export function makeWindow({ w = 0.5, h = 0.9, depth = 0.22, stoneMat, glassMat, frameMat }) {
  const g = new THREE.Group();
  const box = (bw, bh, bd, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const jz = depth / 2 - 0.05;
  box(0.12, h + 0.24, depth, -(w / 2 + 0.06), 0, jz, stoneMat);
  box(0.12, h + 0.24, depth, w / 2 + 0.06, 0, jz, stoneMat);
  box(w + 0.48, 0.14, depth + 0.04, 0, h / 2 + 0.19, jz + 0.02, stoneMat);
  box(w + 0.4, 0.08, depth + 0.12, 0, -h / 2 - 0.04, jz + 0.06, stoneMat);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
  glass.position.set(0, 0, 0.04);
  g.add(glass);
  box(0.03, h, 0.03, 0, 0, 0.07, frameMat);
  box(w, 0.03, 0.03, 0, 0, 0.07, frameMat);
  box(0.03, h, 0.03, -w / 2, 0, 0.07, frameMat);
  box(0.03, h, 0.03, w / 2, 0, 0.07, frameMat);
  box(w, 0.03, 0.03, 0, h / 2, 0.07, frameMat);
  box(w, 0.03, 0.03, 0, -h / 2, 0.07, frameMat);
  return g;
}

export function swapUV(geo) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, v, u);
  }
  return geo;
}
