// 一人称プレイヤー。three.js に依存しない
export class Player {
  constructor(physics, { x = 0, z = 0, yaw = 0 } = {}) {
    this.physics = physics;
    this.x = x; this.z = z;
    this.y = physics.groundAt(x, z);
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.yaw = yaw; this.pitch = -0.05;
    this.onGround = true;
    this.radius = 0.35;
    this.eye = 1.65;
    this.bob = 0;
    this.speedNow = 0;
  }

  // input: { move: {x, y} (-1..1, y = 前), run, jump, lookX, lookY (ラジアン) }
  update(dt, input) {
    this.yaw -= input.lookX;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - input.lookY));

    const ph = this.physics;
    const ground0 = ph.groundAt(this.x, this.z, this.y);
    const inWater = ground0 < -0.15;
    let mx = input.move.x, my = input.move.y;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const speed = (input.run ? 8 : 4.2) * (inWater ? 0.5 : 1);
    // 前 = (-sin yaw, -cos yaw)、右 = (cos yaw, -sin yaw)
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const tx = (-sy * my + cy * mx) * speed, tz = (-cy * my - sy * mx) * speed;
    const acc = this.onGround ? 12 : 2.5, k = 1 - Math.exp(-acc * dt);
    this.vx += (tx - this.vx) * k;
    this.vz += (tz - this.vz) * k;

    // 水平移動 (ふさがれた軸だけ止めて壁沿いに滑らせる)
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    if (ph.blocked(nx, nz, this.y)) {
      if (!ph.blocked(nx, this.z, this.y)) { nz = this.z; this.vz = 0; }
      else if (!ph.blocked(this.x, nz, this.y)) { nx = this.x; this.vx = 0; }
      else { nx = this.x; nz = this.z; this.vx = this.vz = 0; }
    }
    const p = { x: nx, z: nz };
    ph.resolve(p, this.radius);
    if (!ph.blocked(p.x, p.z, this.y)) { this.x = p.x; this.z = p.z; }

    // 垂直
    const g = ph.groundAt(this.x, this.z, this.y);
    if (this.onGround && input.jump) { this.vy = 6.5; this.onGround = false; }
    this.vy -= 20 * dt;
    this.y += this.vy * dt;
    if (this.onGround && this.y > g && this.y - g < 0.5 && this.vy <= 0) this.y = g; // 下り坂に吸い付く
    if (this.y <= g) { this.y = g; this.vy = 0; this.onGround = true; }
    else if (this.y - g > 0.05) this.onGround = false;

    this.speedNow = Math.hypot(this.vx, this.vz);
    if (this.onGround) this.bob += this.speedNow * dt * 1.9;
  }

  // カメラ位置 (頭の揺れ付き)
  eyePosition(out) {
    const amp = Math.min(1, this.speedNow / 4) * 0.045;
    out.x = this.x + Math.cos(this.bob) * amp * 0.5 * Math.cos(this.yaw);
    out.y = this.y + this.eye + Math.abs(Math.sin(this.bob)) * amp;
    out.z = this.z - Math.cos(this.bob) * amp * 0.5 * Math.sin(this.yaw);
    return out;
  }
}
