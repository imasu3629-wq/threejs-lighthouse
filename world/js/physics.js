// 当たり判定 (XZ 平面の円・回転した矩形) と、上に乗れる床
export class Physics {
  constructor(heightAt, { bound = 100, maxWade = 0.7 } = {}) {
    this.heightAt = heightAt;
    this.bound = bound;
    this.maxWade = maxWade;
    this.circles = [];
    this.boxes = [];
    this.platforms = [];
    this.cell = 8;
    this.grid = new Map();
  }

  _key(i, j) { return i * 73856093 ^ j * 19349663; }
  _insert(obj, x, z, r) {
    const c = this.cell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) {
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const k = this._key(i, j);
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(obj);
      }
    }
  }
  _near(x, z) {
    return this.grid.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell))) || [];
  }

  addCircle(x, z, r) {
    const o = { type: 0, x, z, r };
    this.circles.push(o);
    this._insert(o, x, z, r + 1);
  }
  // rot はオブジェクトの rotation.y。hx/hz はローカル半幅
  addBox(x, z, hx, hz, rot = 0) {
    const o = { type: 1, x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot) };
    this.boxes.push(o);
    this._insert(o, x, z, Math.hypot(hx, hz) + 1);
  }
  addPlatform(x, z, hx, hz, rot, y) {
    this.platforms.push({ x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), y });
  }

  _local(o, x, z) {
    const dx = x - o.x, dz = z - o.z;
    return [dx * o.c - dz * o.s, dx * o.s + dz * o.c];
  }

  // 足元の高さ。床は足元から 0.6m 以内なら乗れる
  groundAt(x, z, feetY = Infinity) {
    let g = this.heightAt(x, z);
    for (const p of this.platforms) {
      const [lx, lz] = this._local(p, x, z);
      if (Math.abs(lx) <= p.hx && Math.abs(lz) <= p.hz && p.y > g && feetY >= p.y - 0.6) g = p.y;
    }
    return g;
  }

  // 範囲外か、深い水の中か
  blocked(x, z, feetY) {
    if (x * x + z * z > this.bound * this.bound) return true;
    return this.groundAt(x, z, feetY) < -this.maxWade;
  }

  // 円柱 (半径 r) を障害物から押し出す
  resolve(p, r) {
    for (let iter = 0; iter < 2; iter++) {
      for (const o of this._near(p.x, p.z)) {
        if (o.type === 0) {
          const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
          if (d < m) {
            if (d < 1e-6) { p.x += m; continue; }
            p.x = o.x + dx / d * m; p.z = o.z + dz / d * m;
          }
        } else {
          const [lx, lz] = this._local(o, p.x, p.z);
          const qx = Math.max(-o.hx, Math.min(o.hx, lx)), qz = Math.max(-o.hz, Math.min(o.hz, lz));
          let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
          let nx = lx, nz = lz;
          if (d > 1e-6) {
            if (d >= r) continue;
            nx = qx + ex / d * r; nz = qz + ez / d * r;
          } else {
            // 矩形の内側: 一番近い辺から外へ
            const px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz);
            if (px < pz) nx = Math.sign(lx || 1) * (o.hx + r); else nz = Math.sign(lz || 1) * (o.hz + r);
          }
          // ローカル → ワールド
          p.x = o.x + nx * o.c + nz * o.s;
          p.z = o.z - nx * o.s + nz * o.c;
        }
      }
    }
  }
}
