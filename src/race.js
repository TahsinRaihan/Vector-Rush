// Race rules: grid, laps, positions, rival drivers, pickups, slipstream, and takedowns.
import { Vehicle, collide, damp, angle } from './physics.js';
import { CARS, RIVALS } from './config.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const { abs, sign, sin, min, max } = Math;
export const STEP = 1 / 120;

export class Race {
  constructor(track, carId, { rivals = 7, assist = 0.3, level = 1 } = {}) {
    this.track = track;
    this.laps = track.cfg.laps;
    this.time = -4;
    this.events = [];
    this.lapTimes = [];
    this.lapStart = 0;
    this.takedowns = 0;
    this.done = false;
    this.level = level;
    this.pool = 0;
    this.cars = [];
    for (let i = 0; i <= rivals; i++) {
      const spec = i ? CARS[(carId + i) % CARS.length] : CARS[carId];
      const c = new Vehicle(spec, track, i);
      const slot = i === 0 ? rivals : i - 1;
      c.reset(-14 - Math.floor(slot / 2) * 9 - (slot % 2) * 4, slot % 2 ? 4 : -4);
      c.start = track.gap(c.s, 0);
      c.dist = c.start;
      c.name = i ? RIVALS[i - 1] : 'You';
      c.finish = 0;
      c.ai = i ? { lane: 0, skill: 0.93 + 0.012 * i + 0.02 * level, stuck: 0, think: i * 0.1, noise: i * 1.7 } : null;
      c.assist = i ? 0 : assist;
      this.cars.push(c);
    }
    this.player = this.cars[0];
    this.input = { steer: 0, gas: 0, brake: 0, drift: false, nitro: false };
  }

  emit(type, data) { this.events.push({ type, data }); }

  // Advances the simulation in fixed steps regardless of display frame rate.
  update(dt, input) {
    this.pool = min(this.pool + dt, 0.12);
    while (this.pool >= STEP) {
      this.pool -= STEP;
      this.tick(STEP, input);
    }
    return this.pool / STEP;
  }

  tick(dt, input) {
    const before = this.time;
    this.time += dt;
    if (this.time < 0) {
      const n = Math.ceil(-this.time);
      if (n !== Math.ceil(-before) && n <= 3) this.emit('count', n);
      for (const c of this.cars) c.rpm = damp(c.rpm, 0.45 + 0.25 * sin(this.time * 9 + c.index), 8, dt);
      return;
    }
    if (before < 0) this.emit('go');
    const t = this.track;
    for (const c of this.cars) {
      const old = c.s;
      c.px = c.x; c.py = c.y; c.pz = c.z; c.ph = c.heading;
      c.step(dt, c.ai || c.finish ? this.drive(c, dt) : input);
      c.dist += t.gap(c.s, old);
      if (!c.finish && c.dist >= this.laps * t.length) {
        c.finish = this.time;
        if (!c.index) this.complete();
      }
      for (const e of c.events) this.emit(e.type, { car: c, data: e.data });
      c.events.length = 0;
    }
    this.contacts();
    this.pickups(dt);
    this.slipstream(dt);
    const p = this.player, lap = this.lapTimes.length;
    if (!p.finish && p.dist >= (lap + 1) * t.length) this.crossLine();
  }

  crossLine() {
    const time = this.time - this.lapStart;
    this.lapTimes.push(time);
    this.lapStart = this.time;
    this.emit('lap', { time, left: this.laps - this.lapTimes.length });
  }

  complete() {
    this.crossLine();
    this.done = true;
    this.place = this.order().indexOf(this.player) + 1;
    this.emit('finish', this.place);
  }

  order() {
    return [...this.cars].sort((a, b) => a.finish && b.finish ? a.finish - b.finish : a.finish ? -1 : b.finish ? 1 : b.dist - a.dist);
  }

  // Rival driver: pure pursuit of the racing line, a braking-aware speed target, and overtaking.
  drive(c, dt) {
    const t = this.track, ai = (c.ai ??= { lane: 0, skill: 0.85, stuck: 0, think: 0, noise: 0 });
    ai.want ??= 0;
    ai.pace ??= ai.skill;
    const inp = (ai.inp ??= { steer: 0, gas: 1, brake: 0, drift: false, nitro: false });
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = 0.1;
      ai.want = 0;
      const mine = t.line(c.s + 20);
      for (const o of this.cars) {
        if (o === c || o.wreck > 0) continue;
        const g = t.gap(o.s, c.s);
        if (g > 0 && g < 14 + max(0, c.u - o.u) * 1.6 && abs(o.lat - c.lat) < 2.7) {
          const dir = o.lat > 0 ? -1 : 1;
          ai.want = clamp(o.lat + dir * 3.6 - mine, -9, 9);
        }
      }
      if (!ai.want) ai.want = sin(this.time * 0.3 + ai.noise * 3) * 1.6;
      const gap = c.dist - this.player.dist;
      c.powerScale = c.finish ? 0.7 : clamp(1.0 - gap * 0.0016, 0.7, 1.15) * (0.9 + 0.05 * this.level);
      // Rivals ease off when well ahead of the player and push when behind.
      const ease = [0.0022, 0.0014, 0.0006][this.level], least = [0.62, 0.72, 0.86][this.level];
      ai.pace = c.finish ? 0.8 : (ai.skill - 0.13 + 0.05 * this.level) * clamp(1 - (gap - 25) * ease, least, 1.06);
      ai.cap = c.vmax * clamp(1.0 - (gap - 25) * ease * 0.7, least + 0.1, 1.05);
      const straight = t.safeSpeed(c.s, c.u, 22, 15) > c.vmax;
      inp.nitro = straight && !c.boost && c.nitro > 60 && !c.finish && gap < 60 && sin(this.time + ai.noise * 5) > 0.3;
    }
    ai.lane = damp(ai.lane, ai.want, 1.6, dt);
    const look = 10 + c.u * 0.5;
    const lat = clamp(t.line(c.s + look) + ai.lane, -t.half + 2.6, t.half - 2.6);
    const q = t.point(c.s + look, lat, (ai.q ??= {}));
    const path = c.heading - Math.atan2(c.v, max(5, c.u));
    const dx = q.x - c.x, dz = q.z - c.z;
    const err = -angle(Math.atan2(dx, dz) - path);
    // Convert the arc through the look-ahead point into the steering fraction that produces it.
    const arc = (2 * sin(err)) / Math.hypot(dx, dz);
    const grip = c.spec.mu * (9.81 + min(14, 0.0024 * c.u * c.u));
    inp.steer = clamp((arc * max(60, c.u * c.u)) / grip * 1.05 + (arc * c.u - c.r) * 0.35, -1, 1);
    const target = min(ai.cap ?? 999, t.safeSpeed(c.s, c.u, grip * 0.78 * ai.pace, 16) * (0.97 + 0.03 * ai.pace));
    inp.gas = c.u < target ? 1 : 0;
    inp.brake = c.u > target + 2.5 ? clamp((c.u - target) / 9, 0.2, 1) : 0;
    // Rivals brake in a straight line, so only a deliberate request starts a drift.
    if (inp.brake) inp.steer = clamp(inp.steer, -0.34 - 0.6 * (1 - inp.brake), 0.34 + 0.6 * (1 - inp.brake)), inp.brake = abs(inp.steer) > 0.34 ? 0 : inp.brake;
    ai.stuck = c.u < 6 && c.wreck <= 0 ? ai.stuck + dt : 0;
    if (ai.stuck > 2.2) { ai.stuck = 0; c.respawn(); }
    return inp;
  }

  contacts() {
    const cars = this.cars, t = this.track;
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j];
        const ds = abs(t.gap(a.s, b.s));
        if (ds > 6) continue;
        const force = collide(a, b);
        if (!force) continue;
        if (force > 1.5) this.emit('contact', { a, b, force });
        // The boosting or faster car can wreck the other one.
        for (const [x, y] of [[a, b], [b, a]]) {
          const need = x.boost === 3 ? 0.5 : x.boost ? 3.6 : 8.5;
          const edge = x.u * (x.boost ? 1.15 : 1) - y.u;
          if (force > need && edge > 1 && y.wreck <= 0 && !y.ghost && (x === this.player || (y === this.player ? force > 13 && this.level > 1 : force > 9))) {
            const h = x.heading, push = sign(y.lat - x.lat) || 1;
            y.startWreck(Math.sin(h) * x.u - Math.cos(h) * push * 9, Math.cos(h) * x.u + Math.sin(h) * push * 9, 'takedown', x);
            if (x === this.player) { this.takedowns++; x.addNitro(30); this.emit('takedown', y); }
            break;
          }
        }
      }
  }

  pickups(dt) {
    for (const b of this.track.bottles) {
      if (b.taken > 0) { b.taken -= dt; continue; }
      for (const c of this.cars)
        if (c.grounded && c.wreck <= 0 && abs(b.lat - c.lat) < 1.9 && abs(this.track.gap(b.s, c.s)) < 2.6) {
          b.taken = 7;
          c.addNitro(c.index ? 9 : 14);
          if (!c.index) this.emit('bottle', b);
          break;
        }
    }
  }

  slipstream(dt) {
    for (const c of this.cars) {
      let on = 0;
      if (c.u > 40 && c.grounded)
        for (const o of this.cars) {
          if (o === c) continue;
          const g = this.track.gap(o.s, c.s);
          if (g > 5 && g < 32 && abs(o.lat - c.lat) < 2.1) { on = 1; break; }
        }
      const was = c.draft;
      c.draft = damp(c.draft, on, 3, dt);
      if (c.draft > 0.6) { c.addNitro(4 * dt); if (was <= 0.6 && !c.index) this.emit('draft'); }
    }
  }
}
