// キーボード + マウス (ポインタロック) とタッチ (仮想スティック + 視点ドラッグ)
export class Input {
  constructor(dom, { touch }) {
    this.dom = dom;
    this.touch = touch;
    this.enabled = false;
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.lookX = 0; this.lookY = 0;
    this.jumpQueued = false;
    this.runToggle = false;
    this.joy = null; // { id, ox, oy }
    this.lookPointer = null; // { id, x, y }
    this.dragMouse = null;
    this.sens = 0.0022;
    this.touchSens = 0.0055;

    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.jumpQueued = true; e.preventDefault(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom) {
        this.lookX += e.movementX * this.sens;
        this.lookY += e.movementY * this.sens;
      } else if (this.dragMouse) {
        this.lookX += (e.clientX - this.dragMouse.x) * this.sens * 1.5;
        this.lookY += (e.clientY - this.dragMouse.y) * this.sens * 1.5;
        this.dragMouse = { x: e.clientX, y: e.clientY };
      }
    });

    dom.addEventListener('pointerdown', (e) => this._down(e));
    addEventListener('pointermove', (e) => this._moveP(e));
    addEventListener('pointerup', (e) => this._up(e));
    addEventListener('pointercancel', (e) => this._up(e));

    // タッチ用 UI
    this.joyBase = document.getElementById('joy-base');
    this.joyKnob = document.getElementById('joy-knob');
    const jump = document.getElementById('btn-jump'), run = document.getElementById('btn-run');
    jump.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.jumpQueued = true; });
    run.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.runToggle = !this.runToggle;
      run.classList.toggle('on', this.runToggle);
    });
  }

  _down(e) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') { this.dragMouse = { x: e.clientX, y: e.clientY }; return; }
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45 && !this.joy) {
      this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      this.joyBase.style.display = this.joyKnob.style.display = 'block';
      this._placeJoy(e.clientX, e.clientY, e.clientX, e.clientY);
    } else if (!this.lookPointer) {
      this.lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  }
  _moveP(e) {
    if (this.joy && e.pointerId === this.joy.id) {
      const R = 60;
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx = dx / l * R; dy = dy / l * R; }
      this.move.x = dx / R; this.move.y = -dy / R;
      this._placeJoy(this.joy.ox, this.joy.oy, this.joy.ox + dx, this.joy.oy + dy);
    } else if (this.lookPointer && e.pointerId === this.lookPointer.id) {
      this.lookX += (e.clientX - this.lookPointer.x) * this.touchSens;
      this.lookY += (e.clientY - this.lookPointer.y) * this.touchSens;
      this.lookPointer.x = e.clientX; this.lookPointer.y = e.clientY;
    }
  }
  _up(e) {
    if (e.pointerType === 'mouse') this.dragMouse = null;
    if (this.joy && e.pointerId === this.joy.id) {
      this.joy = null; this.move.x = this.move.y = 0;
      this.joyBase.style.display = this.joyKnob.style.display = 'none';
    }
    if (this.lookPointer && e.pointerId === this.lookPointer.id) this.lookPointer = null;
  }
  _placeJoy(ox, oy, kx, ky) {
    this.joyBase.style.transform = `translate(${ox - 60}px, ${oy - 60}px)`;
    this.joyKnob.style.transform = `translate(${kx - 26}px, ${ky - 26}px)`;
  }

  // 1 フレーム分の入力を取り出す
  read() {
    const k = this.keys;
    let mx = this.move.x, my = this.move.y;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) my += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    }
    const out = {
      move: { x: mx, y: my },
      run: k.has('ShiftLeft') || k.has('ShiftRight') || this.runToggle,
      jump: this.jumpQueued,
      lookX: this.lookX, lookY: this.lookY,
    };
    this.jumpQueued = false; this.lookX = 0; this.lookY = 0;
    if (!this.enabled) { out.move.x = out.move.y = 0; out.jump = false; }
    return out;
  }
}
