// Vehicle dynamics. Planar bicycle model with slip-curve tires, load transfer, aerodynamics and gearing,
// extended with an assisted drift state, ramp flight, stunts, and wrecks.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const { sin, cos, atan, atan2, abs, sign, hypot, min, max, PI } = Math;
const G = 9.81;
const AIR_G = 13.5;
const WHEELBASE = 2.8, A = 1.31, B = 1.49, CG = 0.42, INERTIA = 1.9;
const GEARS = [0, 3.1, 2.12, 1.58, 1.24, 1.0, 0.83, 0.7];
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angle = (a) => atan2(sin(a), cos(a));
export const NITRO = {
  0: { acc: 0, top: 1, use: 0, name: '' },
  1: { acc: 9, top: 1.12, use: 21, name: 'NITRO' },
  2: { acc: 14, top: 1.19, use: 19, name: 'PERFECT NITRO' },
  3: { acc: 20, top: 1.28, use: 31, name: 'SHOCKWAVE' },
};

// Tire force coefficient against slip angle (simplified Magic Formula, peak near 0.14 rad).
const tire = (a) => sin(1.45 * atan(10.5 * a));

export class Vehicle {
  constructor(spec, track, index) {
    this.spec = spec;
    this.track = track;
    this.index = index;
    this.frame = {};
    this.events = [];
    this.vmax = spec.top / 3.6;
    this.powerScale = 1;
    this.assist = 0;
    this.sens = 1;
    this.reset(0, 0);
  }

  reset(s, lat) {
    const q = this.track.point(s, lat, this.frame);
    Object.assign(this, {
      x: q.x, y: q.y, z: q.z, s: this.track.wrap(s), lat, heading: q.heading,
      u: 0, v: 0, r: 0, vy: 0, steer: 0, delta: 0, ax: 0, ay: 0, gear: 1, rpm: 0.15, shift: 0,
      grounded: true, airTime: 0, airTotal: 0, stunt: '', roll: 0, spin: 0, flipDir: 1,
      drift: 0, driftTime: 0, driftHold: 1, slideAngle: 0, slideRate: 0, slip: 0, beta: 0,
      nitro: 40, boost: 0, boostTime: 0, boostFull: false, nitroHeld: false,
      wreck: 0, ghost: 0, tumble: null, pitch: q.slope, bankAngle: q.bank, braking: false, throttle: 0,
      draft: 0, hit: 0, land: 0, wallTime: 0, scrape: 0,
    });
  }

  get speed() { return hypot(this.u, this.v); }

  emit(type, data = 0) { this.events.push({ type, data }); }

  addNitro(n) { this.nitro = clamp(this.nitro + n, 0, 100); }

  // A second press inside the timing window upgrades the boost; from a full tank it becomes a shockwave.
  pressNitro() {
    if (this.wreck > 0) return;
    if (!this.boost) {
      if (this.nitro < 8) return;
      this.boostFull = this.nitro > 97;
      this.boost = 1;
      this.boostTime = 0;
      this.emit('nitro', 1);
    } else if (this.boost === 1) {
      if (this.boostFull && this.boostTime < 0.5) {
        this.boost = 3;
        this.emit('nitro', 3);
      } else if (this.boostTime > 0.55 && this.boostTime < 1.05) {
        this.boost = 2;
        this.emit('nitro', 2);
      } else {
        this.boost = 0;
      }
    }
  }

  step(dt, input) {
    if (this.wreck > 0) return this.stepWreck(dt);
    this.ghost = max(0, this.ghost - dt);
    this.hit = max(0, this.hit - dt);
    this.scrape = max(0, this.scrape - dt * 4);
    const t = this.track, f = t.at(this.s, this.frame);
    if (input.nitro && !this.nitroHeld) this.pressNitro();
    this.nitroHeld = !!input.nitro;
    if (this.boost) {
      this.boostTime += dt;
      this.nitro -= NITRO[this.boost].use * dt;
      if (this.nitro <= 0) { this.nitro = 0; this.boost = 0; }
    }
    this.steer = damp(this.steer, input.steer, abs(input.steer) < 0.05 || input.steer * this.steer < 0 ? 18 : 12 * this.sens, dt);
    this.throttle = input.gas;
    this.braking = input.brake > 0 && this.u > 1;

    if (this.grounded) {
      this.updateDrift(dt, input);
      if (this.drift) this.stepDrift(dt, f);
      else this.stepGrip(dt, input, f);
    } else {
      this.r = damp(this.r, 0, 1.5, dt);
      // Flight follows the road direction so a jump into a bend stays on the circuit.
      this.heading -= (f.k * this.u * cos(this.heading - f.heading) + this.steer * 0.1) * dt;
      this.heading += angle(f.heading - this.heading) * min(1, 1.2 * dt);
      this.v = damp(this.v, 0, 1.5, dt);
      this.u -= this.drag(this.u) * dt;
      this.ax = damp(this.ax, 0, 6, dt);
    }

    const sh = sin(this.heading), ch = cos(this.heading);
    this.x += (this.u * sh - this.v * ch) * dt;
    this.z += (this.u * ch + this.v * sh) * dt;
    const q = t.project(this.x, this.z, this.s);
    this.s = q.s;
    this.lat = q.lat;
    this.walls(dt);
    this.vertical(dt);
    this.gearbox(dt);
  }

  // Steering aid that eases the car away from a barrier it is about to touch.
  edge() {
    if (!this.assist) return 0;
    const near = clamp((abs(this.lat) - this.track.half + 4.4) / 3, 0, 1), side = sign(this.lat);
    const out = -angle(this.heading - this.v / max(15, this.u) - this.frame.heading) * side;
    return side * near * clamp(0.25 + out * 9, 0, 1) * (0.5 + this.assist);
  }

  // Downforce per unit mass.
  down(u) { const k = this.spec.aero; return min(14 * k, 0.0024 * k * u * u); }

  drag(u) { return ((this.spec.power * 1.02) / this.vmax ** 3) * u * abs(u); }

  engine(u) {
    const n = NITRO[this.boost];
    const cap = this.vmax * n.top * (1 + this.draft * 0.05);
    let a = min(15.5, (this.spec.power * this.powerScale * (1 + this.draft * 0.12)) / max(u, 8));
    if (this.shift > 0) a *= 0.35;
    a += n.acc * this.spec.boost;
    return a * clamp((cap - u) / 4 + 0.35, 0, 1);
  }

  stepGrip(dt, input, f) {
    let { u, v, r } = this;
    const mu = this.spec.mu;
    const down = this.down(u);
    const latMax = mu * (G + down);
    // Steering range narrows with speed so full lock stays near peak grip instead of past it.
    const lock = min(0.52, atan((WHEELBASE * latMax) / max(36, u * u)) + 0.085);
    const assist = this.assist * atan(WHEELBASE * f.k) * clamp(u / 20, 0, 1);
    const align = this.assist * (1 - abs(this.steer)) * clamp(-angle(f.heading - this.heading), -0.2, 0.2) * 0.35;
    this.delta = this.steer * lock + assist + align - this.edge() * 0.022;

    let ax = 0;
    if (input.brake > 0) {
      if (u > 0.5) ax = -min(mu * (G + down) * 0.92, 30) * input.brake;
      else ax = u > -9 ? -7 : 0;
    } else if (input.gas > 0) ax = this.engine(u) * input.gas;
    else ax = u > 0 ? -2.6 : 4;
    if (this.boost && input.brake <= 0 && input.gas <= 0) ax = this.engine(u);
    ax -= this.drag(u);

    // Axle loads per unit mass, including longitudinal transfer and downforce.
    const shift = clamp((ax * CG) / WHEELBASE, -4, 4);
    const Nf = max(1, ((G + down) * B) / WHEELBASE - shift);
    const Nr = max(1, ((G + down) * A) / WHEELBASE + shift);

    const side = -G * f.bank * cos(this.heading - f.heading) * -1;
    if (u < 7) {
      const target = (u * Math.tan(this.delta)) / WHEELBASE;
      r = damp(r, target, 14, dt);
      v = damp(v, 0, 10, dt);
    } else {
      const af = atan2(v + A * r, u) - this.delta;
      const ar = atan2(v - B * r, u);
      const gripR = Math.sqrt(max(0.3, 1 - (clamp(ax, -30, 12) / (mu * (G + down)) * 0.55) ** 2));
      const Ff = -mu * Nf * tire(af) * (input.brake > 0 ? 0.86 : 1);
      const Fr = -mu * 1.07 * Nr * tire(ar) * gripR;
      v += (Ff * cos(this.delta) + Fr + side - u * r) * dt;
      r += ((A * Ff * cos(this.delta) - B * Fr) / INERTIA) * dt;
      // Stability control: limits yaw that the tires cannot support.
      const rMax = (latMax * 1.05) / u;
      if (abs(r) > rMax) r = damp(r, sign(r) * rMax, 9, dt);
      r *= 1 - 0.9 * dt;
      ax += v * r - abs(Ff * sin(this.delta)) * 0.6;
      this.ay = damp(this.ay, Ff + Fr, 14, dt);
    }
    u += (ax - G * f.slope * cos(this.heading - f.heading)) * dt;
    if (input.gas <= 0 && input.brake <= 0 && abs(u) < 0.3) u = 0;
    this.ax = damp(this.ax, ax, 12, dt);
    this.u = u;
    this.v = v;
    this.r = r;
    this.heading -= r * dt;
    this.slip = u > 7 ? atan2(v, u) : 0;
  }

  // Tap or hold the handbrake while steering to break the rear loose. Holding the steering into the slide
  // sustains it; countersteering or centering the wheel without the handbrake ends it.
  updateDrift(dt, input) {
    const brakeTurn = input.brake > 0 && abs(input.steer) > 0.35;
    const pull = (input.drift || brakeTurn) && this.u > 15;
    if (!this.drift) {
      if (pull && abs(input.steer) > 0.2) {
        this.drift = sign(input.steer);
        this.driftTime = 0;
        this.driftHold = 1;
        this.slideRate = 0;
        this.slideAngle = this.drift * abs(this.slip) * 0.5;
        this.emit('drift');
      }
      return;
    }
    this.driftTime += dt;
    const into = this.steer * this.drift;
    this.addNitro(12 * this.driftHold * clamp(abs(this.slip) / 0.5, 0.3, 1.3) * dt);
    const keep = this.speed > 14 && (input.drift ? into > -0.75 : brakeTurn || (input.gas > 0 && into > 0.3 && abs(this.frame.k) > 0.0035));
    if (!keep && this.driftHold === 1 && this.driftTime > 0.8) this.emit('driftEnd', this.driftTime);
    this.driftHold = keep ? min(1, this.driftHold + dt * 4) : this.driftHold - dt * 3.4;
    if (this.driftHold <= 0) { this.drift = 0; this.v *= 0.5; return; }
    // Flicking the wheel the other way with the handbrake held swaps the slide direction.
    if (input.drift && into < -0.7 && this.driftTime > 0.35) { this.drift = -this.drift; this.driftTime = 0.12; }
  }

  // Powerslide: the travel path curves with available grip while the body swings on a sprung slip angle.
  // Steering in deepens the angle and tightens the line, steering out opens both.
  stepDrift(dt, f) {
    const V = this.speed, d = this.drift, hold = this.driftHold, into = this.steer * d;
    const path = this.heading - atan2(this.v, this.u);
    const grip = this.spec.mu * 0.94 * (G + this.down(V)) + 3;
    // With driving aid the slide leans toward the bend of the road, leaving steering free to place the car.
    const aid = this.assist ? 0.55 + this.assist * 0.5 : 0, off = angle(f.heading - path);
    const guide = aid * clamp((V * V * f.k) / grip - off * 2.2, -0.9, 0.9);
    let lateral = grip * clamp(d * 0.36 * hold * (1 - aid) + this.steer * (0.64 - aid * 0.18) + guide, -1, 1) - this.edge() * 14;
    // Close to a barrier the slide settles parallel to it instead of running into it.
    const side = sign(this.lat), near = aid ? clamp((abs(this.lat) - this.track.half + 7) / 3.5, 0, 1) : 0, along = V * V * f.k - off * 2.6 * grip;
    if ((lateral - along) * side > 0) lateral += (along - lateral) * near;
    const ease = clamp(this.driftTime * 5, 0, 1);
    const omega = ((lateral + G * f.bank) / V) * ease + (1 - ease) * this.r;
    const newPath = path - omega * dt;
    const want = d * clamp(0.4 + 0.3 * into, 0.08, 0.78) * this.spec.slide * clamp(V / 26, 0.65, 1) * hold;
    // A slightly underdamped spring gives the tail a quick swing out and a small settle.
    this.slideRate += (70 * (want - this.slideAngle) - 12.5 * this.slideRate) * dt;
    this.slideAngle = clamp(this.slideAngle + this.slideRate * dt, -0.95, 0.95);
    const old = this.heading;
    this.heading = newPath - this.slideAngle;
    this.r = damp(this.r, -angle(this.heading - old) / dt, 20, dt);
    const acc = this.engine(V) * (0.55 + 0.37 * this.throttle) - this.drag(V) - 7 * sin(abs(this.slideAngle)) - (this.braking ? 9 : 0) - G * f.slope;
    const nv = max(10, V + acc * dt);
    this.u = nv * cos(this.slideAngle);
    this.v = -nv * sin(this.slideAngle);
    this.slip = atan2(this.v, this.u);
    this.delta = damp(this.delta, this.slip * 0.95 + this.steer * 0.12, 14, dt);
    this.ax = damp(this.ax, acc, 8, dt);
    this.ay = damp(this.ay, lateral, 8, dt);
  }

  walls(dt) {
    const t = this.track, lim = t.half - 1.05 - abs(sin(this.heading - this.frame.heading)) * 1.1;
    if (abs(this.lat) <= lim) return;
    const f = t.at(this.s, this.frame), side = sign(this.lat), over = abs(this.lat) - lim;
    // Outward wall direction in world space.
    const nx = -f.fz * side, nz = f.fx * side;
    this.x -= nx * over;
    this.z -= nz * over;
    this.lat = side * lim;
    const sh = sin(this.heading), ch = cos(this.heading);
    let wx = this.u * sh - this.v * ch, wz = this.u * ch + this.v * sh;
    const out = wx * nx + wz * nz;
    if (out <= 0) return;
    if (out > (this.assist ? 42 : 32) && !this.ghost) { this.startWreck(wx - nx * out * 1.5, wz - nz * out * 1.5, 'wall'); return; }
    const along = wx * f.fx + wz * f.fz;
    const keep = 1 - min(0.3, out * 0.009) - 0.12 * dt;
    wx = f.fx * along * keep - nx * out * 0.22;
    wz = f.fz * along * keep - nz * out * 0.22;
    // Rotate the nose toward the road so the car never sticks to the barrier.
    const face = angle((along >= 0 ? f.heading : f.heading + PI) + side * 0.03 - this.heading);
    this.heading += face * min(1, dt * 7 + out * 0.03);
    const h2 = this.heading;
    this.u = wx * sin(h2) + wz * cos(h2);
    this.v = -wx * cos(h2) + wz * sin(h2);
    this.r *= 0.6;
    this.scrape = 1;
    this.scrapeSide = side;
    if (out > 5 && this.hit <= 0) { this.hit = 0.35; this.emit('wall', out); if (out > 9) this.drift = 0; }
  }

  groundAt(s, lat, y) {
    const f = this.track.at(s, this.frame);
    let h = f.y - f.bank * lat;
    const ramp = this.track.rampAt(s, lat, 0.4);
    if (ramp) {
      const top = h + this.track.constructor.rampHeight(ramp, this.track.gap(s, ramp.s));
      if (top < y + 0.9) { this.ramp = ramp; return top; }
    }
    this.ramp = null;
    return h;
  }

  vertical(dt) {
    const g = this.groundAt(this.s, this.lat, this.y), prev = this.lastRamp;
    const f = this.frame, along = cos(this.heading - f.heading);
    if (this.grounded) {
      if (prev && !this.ramp && this.y - g > 0.7) {
        this.launch(prev);
      } else {
        this.vy = clamp((g - this.y) / dt, -30, 30);
        this.y = g;
        let slope = f.slope * along;
        if (this.ramp) {
          const d = this.track.gap(this.s, this.ramp.s), T2 = this.track.constructor;
          slope += ((T2.rampHeight(this.ramp, d + 0.8) - T2.rampHeight(this.ramp, d - 0.8)) / 1.6) * along;
        }
        this.pitch = damp(this.pitch, slope, 16, dt);
        this.bankAngle = damp(this.bankAngle, f.bank * along, 12, dt);
      }
    } else {
      this.vy -= AIR_G * dt;
      this.y += this.vy * dt;
      this.airTime += dt;
      const k = clamp(this.airTime / this.airTotal, 0, 1), e = k * k * (3 - 2 * k);
      if (this.stunt === 'barrel') this.roll = e * 2 * PI * this.turns * this.flipDir;
      else if (this.stunt === 'spin') this.spin = e * 2 * PI * this.turns * this.flipDir;
      this.pitch = damp(this.pitch, clamp((this.vy / max(20, this.u)) * 0.8, -0.3, 0.3), 2.5, dt);
      this.bankAngle = damp(this.bankAngle, 0, 2, dt);
      if (this.y <= g) this.touchdown(g);
    }
    this.lastRamp = this.ramp;
  }

  launch(ramp) {
    const rise = (ramp.h / ramp.len) * 1.5;
    this.vy = clamp(this.u * rise * 0.62 + this.u * this.frame.slope, 4, 13.5);
    this.grounded = false;
    this.airTime = 0;
    // Predict flight time so a stunt always finishes level.
    let y = this.y, vy = this.vy, s = this.s, T0 = 0;
    const q = {};
    while (T0 < 5) {
      T0 += 0.03; vy -= AIR_G * 0.03; y += vy * 0.03; s += this.u * 0.03;
      this.track.at(s, q);
      if (y <= q.y - q.bank * this.lat) break;
    }
    this.airTotal = T0 * 0.94;
    this.flipDir = this.drift || sign(this.steer) || 1;
    this.stunt = '';
    if (ramp.type === 'barrel' && this.u > 38) { this.stunt = 'barrel'; this.turns = T0 > 2.1 ? 2 : 1; }
    else if (this.drift || abs(this.steer) > 0.75) { this.stunt = 'spin'; this.turns = 1; }
    this.drift = 0;
    this.v *= 0.35;
    this.emit('launch', this.stunt);
  }

  touchdown(g) {
    const impact = -this.vy;
    this.y = g;
    this.grounded = true;
    this.vy = 0;
    this.roll = this.spin = 0;
    this.land = clamp(impact / 16, 0.15, 1);
    const gain = this.stunt === 'barrel' ? 28 * this.turns : this.stunt === 'spin' ? 24 : this.airTime > 0.9 ? 12 : 0;
    this.addNitro(gain);
    this.emit('land', { impact, stunt: this.stunt, turns: this.turns, air: this.airTime, gain });
    this.stunt = '';
  }

  gearbox(dt) {
    this.shift = max(0, this.shift - dt);
    const ratio = abs(this.u) / (this.vmax * 1.04);
    let rpm = clamp(ratio * (GEARS[this.gear] / GEARS[7]), 0, 1.08);
    if (this.shift <= 0) {
      if (rpm > 0.95 && this.gear < 7) { this.gear++; this.shift = 0.14; this.emit('shift', 1); }
      else if (this.gear > 1 && ratio * (GEARS[this.gear - 1] / GEARS[7]) < 0.72) { this.gear--; this.shift = 0.1; this.emit('shift', -1); }
    }
    rpm = clamp(ratio * (GEARS[this.gear] / GEARS[7]), 0.13, 1);
    if (!this.grounded && this.throttle) rpm = min(1, rpm + 0.12);
    this.rpm = damp(this.rpm, rpm, 16, dt);
  }

  startWreck(wx, wz, why, by = null) {
    if (this.wreck > 0) return;
    this.wreck = 2.1;
    this.boost = 0;
    this.drift = 0;
    this.stunt = '';
    const V = hypot(wx, wz), d = sign(this.lat || 1);
    this.tumble = { vx: wx * 0.72, vz: wz * 0.72, vy: 4.5 + min(4, V * 0.05), wx: 2 + V * 0.03, wy: d * 1.6, wz: d * (3.5 + V * 0.05), rx: 0, ry: 0, rz: 0 };
    this.emit('wreck', { why, by });
  }

  stepWreck(dt) {
    const w = this.tumble, t = this.track;
    this.wreck -= dt;
    w.vy -= G * 1.6 * dt;
    this.x += w.vx * dt; this.z += w.vz * dt; this.y += w.vy * dt;
    const q = t.project(this.x, this.z, this.s);
    this.s = q.s; this.lat = q.lat;
    if (abs(q.lat) > t.half - 1) {
      const f = t.at(this.s, this.frame), side = sign(q.lat), nx = -f.fz * side, nz = f.fx * side, o = w.vx * nx + w.vz * nz;
      this.x -= nx * (abs(q.lat) - t.half + 1); this.z -= nz * (abs(q.lat) - t.half + 1);
      if (o > 0) { w.vx -= nx * o * 1.4; w.vz -= nz * o * 1.4; }
    }
    const g = this.groundAt(this.s, clamp(this.lat, -t.half, t.half), this.y);
    if (this.y < g) {
      this.y = g;
      if (w.vy < -2) this.emit('bounce', -w.vy);
      w.vy = abs(w.vy) * 0.34;
      const k = Math.exp(-dt * 3 - 0.12);
      w.wx *= k; w.wz *= k; w.wy *= k; w.vx *= 0.9; w.vz *= 0.9;
    }
    w.vx *= 1 - 0.5 * dt; w.vz *= 1 - 0.5 * dt;
    w.rx += w.wx * dt; w.ry += w.wy * dt; w.rz += w.wz * dt;
    this.u = hypot(w.vx, w.vz); this.v = 0;
    if (this.wreck <= 0) this.respawn();
  }

  respawn() {
    const { nitro, s } = this;
    this.reset(s, clamp(this.lat, -this.track.half * 0.4, this.track.half * 0.4));
    this.u = 34;
    this.nitro = nitro;
    this.ghost = 2.2;
    this.gear = 3;
    this.emit('respawn');
  }
}

// Two-circle hull contact between cars with a momentum exchange. Returns the closing speed, or 0.
export function collide(a, b) {
  if (a.wreck > 0 || b.wreck > 0 || a.ghost > 0 || b.ghost > 0 || abs(a.y - b.y) > 1.3) return 0;
  const dx = a.x - b.x, dz = a.z - b.z;
  if (dx * dx + dz * dz > 30) return 0;
  const R = 1.98;
  let best = 0, nx = 0, nz = 0, pa = 0, pb = 0;
  for (const i of [-1.25, 0, 1.25])
    for (const j of [-1.25, 0, 1.25]) {
      const ex = dx + sin(a.heading) * i - sin(b.heading) * j, ez = dz + cos(a.heading) * i - cos(b.heading) * j;
      const d = hypot(ex, ez);
      if (R - d > best) { best = R - d; nx = ex / (d || 1); nz = ez / (d || 1); pa = i; pb = j; }
    }
  if (!best) return 0;
  a.x += nx * best * 0.5; a.z += nz * best * 0.5;
  b.x -= nx * best * 0.5; b.z -= nz * best * 0.5;
  const vel = (c) => [c.u * sin(c.heading) - c.v * cos(c.heading), c.u * cos(c.heading) + c.v * sin(c.heading)];
  const va = vel(a), vb = vel(b);
  const rel = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * nz;
  if (rel >= 0) return 0;
  const J = -rel * 0.62;
  for (const [c, w, k, arm] of [[a, va, J, pa], [b, vb, -J, pb]]) {
    w[0] += nx * k; w[1] += nz * k;
    c.u = w[0] * sin(c.heading) + w[1] * cos(c.heading);
    c.v = -w[0] * cos(c.heading) + w[1] * sin(c.heading);
    const lateral = (-nx * cos(c.heading) + nz * sin(c.heading)) * k;
    c.r = clamp(c.r + lateral * arm * 0.05, -1.6, 1.6);
  }
  return -rel;
}
