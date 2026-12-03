import { clamp } from './util.js';

export const H = 4.4; // 台地の高さ
export const DIR = { x: 0.6, z: 0.8 }; // 扉・階段・桟橋の向き (正規化済み)
export const PERP = { x: -0.8, z: 0.6 };
export const FRONT_ANGLE = Math.atan2(DIR.x, DIR.z);
export const HOUSE = { x: -5.3, z: 2.8, rotY: 0.25, span: 2.6, len: 3.4 };
export const STAIR = { start: 7.6, end: 13.6, bottom: 0.95 };

export const alongOf = (x, z) => x * DIR.x + z * DIR.z;
export const lateralOf = (x, z) => x * PERP.x + z * PERP.z;

// 階段回廊の中心線の高さ
export function corridorHeight(a) {
  const t = clamp((a - 7.5) / 6, 0, 1);
  return H + (STAIR.bottom - H) * t;
}

// 飛び石の位置 (x,z)。メインは塔の扉から階段まで、枝は家の扉から
export function buildPathPoints() {
  const pts = [];
  for (let a = 3.4; a < 7.5; a += 0.62) pts.push({ x: DIR.x * a, z: DIR.z * a, s: 0.5 });
  const branch = [[-3.7, 2.6], [-2.6, 4.0], [-0.8, 4.9], [1.2, 4.9], [2.7, 4.8]];
  for (let i = 0; i < branch.length - 1; i++) {
    const [x0, z0] = branch[i], [x1, z1] = branch[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 0.6));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, s: 0.4 });
    }
  }
  return pts;
}
export const PATH_POINTS = buildPathPoints();

// 小物の置き場 (草を生やさない)
export const PROP_ZONES = [
  { x: 4.2, z: -3.2, r: 1.2 }, // ベンチ
  { x: -3.0, z: 5.6, r: 1.0 }, // 樽
  { x: 3.28, z: 6.54, r: 0.6 }, // ランプ (階段の上り口の脇)
];

export function blockedForGrass(x, z) {
  const r = Math.hypot(x, z);
  if (r < 3.0) return true;
  const a = alongOf(x, z), l = lateralOf(x, z);
  if (a > 2.2 && Math.abs(l) < 1.2) return true;
  const c = Math.cos(HOUSE.rotY), s = Math.sin(HOUSE.rotY);
  const dx = x - HOUSE.x, dz = z - HOUSE.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  if (Math.abs(lx) < HOUSE.span / 2 + 0.5 && Math.abs(lz) < HOUSE.len / 2 + 0.5) return true;
  for (const p of PATH_POINTS) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 0.28) return true;
  for (const p of PROP_ZONES) if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return true;
  return false;
}
