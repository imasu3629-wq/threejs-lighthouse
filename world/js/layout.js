// ワールド全体の配置定数
import { mulberry32 } from './util.js';

export const WORLD = 260;        // 地形の一辺 (m)
export const BOUND = 100;        // 歩ける半径
export const VILLAGE_R = 24;     // 村の平坦部の半径
export const VILLAGE_H = 3;      // 村の地面の高さ
export const PLAZA_R = 10;       // 石畳の広場
export const LAKE = { x: 48, z: 36, r: 22 };
export const HILL = { x: -56, z: -48, h: 15, s: 12 };
export const WINDMILL = { x: -6, z: 70 };

export const PATHS = [
  [[0, 0], [-12, -10], [-26, -22], [-40, -34], [-52, -45]], // 古い塔へ
  [[0, 0], [12, 9.5], [22, 16.5], [30, 22.5]],               // 湖へ
  [[0, 0], [-4, 18], [-9, 36], [-8, 52], [-6, 63]],          // 風車へ
];

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

export function distToPaths(x, z) {
  let d = 1e9;
  for (const p of PATHS) {
    for (let i = 0; i < p.length - 1; i++) d = Math.min(d, segDist(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  }
  return d;
}

// 村の家。広場を囲み、道の出口 (約 38°, 102°, -139°) を避けた角度に置く
const HOUSE_ANGLES = [0, 80, 160, 200, 240, 280, 320];
export const HOUSES = (() => {
  const rand = mulberry32(31);
  return HOUSE_ANGLES.map((deg, i) => {
    const a = (deg * Math.PI) / 180, R = 16.5;
    const x = Math.cos(a) * R, z = Math.sin(a) * R;
    const floors = rand() < 0.45 ? 2 : 1;
    return {
      x, z,
      rot: Math.atan2(-x, -z), // ローカル +z (正面) を広場の中心へ向ける
      w: 4.6 + rand() * 1.0,
      d: 4.0 + rand() * 0.9,
      floors,
      wallH: floors === 2 ? 4.8 : 2.8,
      color: i % 4,
      roof: rand() < 0.6 ? 0 : 1, // 0 = 瓦, 1 = スレート
      doorX: (rand() - 0.5) * 1.2,
      shutters: rand() < 0.6,
      chimney: rand() < 0.7,
    };
  });
})();

// 家の敷地内か (margin 付き)
export function inHouse(x, z, margin = 0) {
  for (const h of HOUSES) {
    const dx = x - h.x, dz = z - h.z, c = Math.cos(h.rot), s = Math.sin(h.rot);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < h.w / 2 + 0.3 + margin && Math.abs(lz) < h.d / 2 + 0.3 + margin + 0.8) return true;
  }
  return false;
}
