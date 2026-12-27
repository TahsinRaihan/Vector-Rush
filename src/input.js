// Unified driving input from keyboard, touch, tilt, and gamepad.
const KEYS = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], gas: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], drift: ['Space'], nitro: ['ShiftLeft', 'ShiftRight', 'KeyE', 'KeyN'] };
export const isTouch = () => matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');

export class Input {
  constructor(settings) {
    this.settings = settings; this.down = new Set(); this.touch = { steer: 0, drift: false, nitro: false }; this.tilt = 0; this.out = { steer: 0, gas: 0, brake: 0, drift: false, nitro: false }; this.actions = {}; this.pad = {};
    addEventListener('keydown', (e) => { if (e.target.closest?.('input,select')) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); this.actions.key?.(e.code); } });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.clear());
    addEventListener('deviceorientation', (e) => { if (e.beta === null) return; const o = (screen.orientation?.angle ?? window.orientation ?? 0) % 360, v = o === 90 ? e.beta : o === 270 || o === -90 ? -e.beta : e.gamma; const a = Math.max(-1, Math.min(1, v / 24)); this.tilt = Math.abs(a) < 0.07 ? 0 : a; });
    this.bindTouch();
  }

  bindTouch() {
    const steer = document.getElementById('t-steer'), knob = document.getElementById('t-knob');
    // Proportional pad: the distance from its center sets the steering angle, with full lock before the edge.
    const show = (x) => { knob.style.transform = `translateX(${x}px)`; };
    const move = (e) => { const b = steer.getBoundingClientRect(), r = b.width * 0.36, x = Math.max(-1, Math.min(1, (e.clientX - b.left - b.width / 2) / r)), a = Math.abs(x); this.touch.steer = a < 0.08 ? 0 : Math.sign(x) * ((a - 0.08) / 0.92) ** 0.85; show(x * r); }, up = () => { this.touch.steer = 0; show(0); };
    steer.addEventListener('pointerdown', (e) => { steer.setPointerCapture(e.pointerId); move(e); }); steer.addEventListener('pointermove', (e) => { if (steer.hasPointerCapture(e.pointerId)) move(e); }); steer.addEventListener('lostpointercapture', up);
    for (const n of ['drift', 'nitro']) { const b = document.getElementById('t-' + n), set = (v) => { this.touch[n] = v; b.classList.toggle('on', v); }; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true); }); b.addEventListener('lostpointercapture', () => set(false)); }
    addEventListener('contextmenu', (e) => isTouch() && e.preventDefault());
  }

  async enableTilt() { const D = window.DeviceOrientationEvent; if (!D) return false; if (D.requestPermission) { try { return (await D.requestPermission()) === 'granted'; } catch { return false; } } return true; }
  rumble(strong, weak, ms) {
    const p = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g?.connected) : null;
    if (p?.vibrationActuator?.playEffect) p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); else if (isTouch()) navigator.vibrate?.(Math.min(120, ms / 2));
  }
  clear() { this.down.clear(); Object.assign(this.touch, { steer: 0, drift: false, nitro: false }); }
  held(n) { return KEYS[n].some((k) => this.down.has(k)); }

  read() {
    const o = this.out, t = this.touch, s = this.settings; o.steer = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0); o.brake = this.held('brake') ? 1 : 0; o.drift = this.held('drift') || t.drift; o.nitro = this.held('nitro') || t.nitro;
    if (t.steer) o.steer = t.steer; else if (s.tilt && isTouch() && !o.steer) o.steer = this.tilt;
    // On touch, the drift button brakes when the car is pointing straight.
    if (t.drift && Math.abs(o.steer) < 0.25) o.brake = 1;
    let gas = this.held('gas') ? 1 : 0; const p = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g?.connected && g.mapping === 'standard') : null;
    if (p) { const x = p.axes[0], b = (i) => p.buttons[i]?.value || 0; if (Math.abs(x) > 0.12) o.steer = Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.3; gas = Math.max(gas, b(7)); o.brake = Math.max(o.brake, b(6)); o.drift ||= b(2) > 0.5 || b(5) > 0.5; o.nitro ||= b(0) > 0.5; for (const [i, a] of [[9, 'Escape'], [3, 'KeyC']]) { const on = b(i) > 0.5; if (on && !this.pad[i]) this.actions.key?.(a); this.pad[i] = on; } }
    o.gas = o.brake ? 0 : s.auto ? 1 : gas; return o;
  }
}
