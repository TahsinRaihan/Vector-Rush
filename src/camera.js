// Race camera: sprung chase view, hood view, start sweep, crash orbit, and finish orbit.
import * as T from 'three';
import { damp, angle } from './physics.js';

export class RaceCamera {
  constructor() { this.cam = new T.PerspectiveCamera(62, 1, 0.25, 4500); this.mode = 0; this.look = new T.Vector3(); this.reset(); }
  reset() { this.yaw = null; this.shake = 0; this.kick = 0; this.lift = 0; this.orbit = 0; this.roll = 0; this.fov = 62; this.lagX = 0; }
  next() { this.mode = (this.mode + 1) % 3; }

  update(race, model, dt, time, rawDt) {
    const c = race.player, cam = this.cam, r = model.root.position, portrait = cam.aspect < 1;
    const h = model.root.rotation.y, path = c.u > 6 && c.wreck <= 0 ? h - c.slip * (c.drift ? 0.88 : 0.55) : h;
    if (this.yaw === null) { this.yaw = path; this.y = r.y; }
    this.yaw += angle(path - this.yaw) * (1 - Math.exp(-(c.grounded ? 7.5 : 4) * dt)); this.y = damp(this.y, r.y, c.grounded ? 22 : 7, dt);
    this.shake = Math.max(0, this.shake - rawDt * 2.2); this.kick = damp(this.kick, c.boost ? (c.boost === 3 ? 1.5 : 1) : 0, c.boost ? 5 : 2.2, dt);
    const sp = Math.min(1, c.u / 105), s = Math.sin(this.yaw), k = Math.cos(this.yaw), buzz = this.shake * this.shake * 0.5 + sp * sp * 0.012 + this.kick * 0.012, j = (a) => Math.sin(time * a) * Math.sin(time * a * 0.73 + 1.3) * buzz;
    let fov = 56 + sp * 16 + this.kick * 9 + (portrait ? 16 : 0), roll = 0;
    if (race.time < -0.6) {
      // Sweep around the car before the lights.
      const t = T.MathUtils.clamp((race.time + 4) / 3.4, 0, 1), e = t * t * (3 - 2 * t), a = h + Math.PI + (1 - e) * 2.5, d = 5.4 + (1 - e) * 0.9; cam.position.set(r.x + Math.sin(a) * d, r.y + 0.7 + e * 1.25, r.z + Math.cos(a) * d); this.look.set(r.x + s * 9 * e, r.y + 0.6 + 0.35 * e, r.z + k * 9 * e); fov = 46 + e * 10 + (portrait ? 16 : 0);
    } else if (c.wreck > 0) {
      this.orbit += rawDt * 0.8; const a = this.yaw + Math.PI + this.orbit * 0.7, d = 8; this.tmp ??= new T.Vector3(); this.tmp.set(r.x + Math.sin(a) * d, r.y + 2.6, r.z + Math.cos(a) * d); cam.position.lerp(this.tmp, 1 - Math.exp(-5 * rawDt)); this.look.set(r.x, r.y + 0.6, r.z);
    } else if (c.finish) {
      this.orbit += rawDt * 0.35; const a = h + 0.5 + this.orbit, d = 6.6; cam.position.set(r.x + Math.sin(a) * d, r.y + 1.3 + Math.sin(this.orbit) * 0.4, r.z + Math.cos(a) * d); this.look.set(r.x, r.y + 0.55, r.z); fov = 48 + (portrait ? 16 : 0);
    } else if (this.mode === 2) {
      const f = Math.sin(h), g = Math.cos(h); cam.position.set(r.x + f * 0.75 + j(61) * 0.4, r.y + 1.12 + model.body.position.y + j(53) * 0.4, r.z + g * 0.75); this.look.set(r.x + f * 20, r.y + 0.9 + c.pitch * 18, r.z + g * 20); fov += 8; roll = -c.bankAngle - c.ay * 0.0006;
    } else {
      this.orbit = 0; const close = this.mode === 1, d = (close ? 4.7 : 5.7) + sp * 0.7 + this.kick * 0.55 + (c.grounded ? 0 : 1), up = (close ? 1.5 : 1.85) + (c.grounded ? 0 : 0.5) + (portrait ? 0.5 : 0), side = (this.swing = damp(this.swing || 0, c.slip * 1.15 - c.steer * 0.22, 5, dt));
      const slope = Math.max(-0.12, Math.min(0.12, c.grounded ? c.pitch : 0)); this.slope = damp(this.slope || 0, slope, 5, dt);
      cam.position.set(r.x - s * d - k * side + j(47), this.y + up - this.slope * d + j(59), r.z - k * d + s * side + j(53)); this.look.set(r.x + s * 10, this.y + 0.95 + this.slope * 10, r.z + k * 10); fov += Math.abs(c.slip) * 9; roll = c.steer * 0.016 + c.slip * 0.1 - c.bankAngle * 0.5;
    }
    this.roll = damp(this.roll, roll, 6, dt); this.fov = race.time < 0 ? fov : damp(this.fov, fov, 5, rawDt); cam.fov = this.fov; cam.up.set(0, 1, 0); cam.lookAt(this.look); cam.rotateZ(this.roll); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
