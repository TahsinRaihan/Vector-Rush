// Headless race simulation: checks circuit shape, finite physics state, lap completion, and driver behavior.
import { Track } from '../src/track.js';
import { TRACKS, CARS } from '../src/config.js';
import { Race } from '../src/race.js';

let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.log('  FAIL', msg); } };
const only = process.argv[2];

for (const cfg of TRACKS.filter((t) => !only || t.id === only)) {
  const t = new Track(cfg);
  const minR = 1 / Math.max(...t.k.map(Math.abs));
  const grade = Math.max(...t.f.map((f) => Math.abs(f[1])));
  let near = 1e9;
  for (let i = 0; i < t.n; i += 3) for (let j = i + 60; j < t.n; j += 3) {
    if (t.n - j + i < 60) continue;
    near = Math.min(near, Math.hypot(t.p[i][0] - t.p[j][0], t.p[i][2] - t.p[j][2]));
  }
  console.log(cfg.id, `length ${t.length.toFixed(0)}m  min radius ${minR.toFixed(0)}m  max grade ${(grade * 100).toFixed(1)}%  closest pass ${near.toFixed(0)}m`);
  check(minR > 45, 'corner too tight'); check(near > cfg.width * 2.5, 'circuit overlaps itself'); check(grade < 0.16, 'grade too steep');

  const race = new Race(t, 0);
  const p = race.player, n = {}, stats = { top: 0, wall: 0, air: 0 };
  const bot = { steer: 0, gas: 1, brake: 0, drift: false, nitro: false };
  // The player slot is driven by the rival controller, with its own nitro presses.
  const shadow = { lane: 0, skill: 0.95, stuck: 0, think: 0, noise: 0.4 };
  while (race.time < 260 && !race.done) {
    p.ai = shadow; const inp = race.drive(p, 1 / 120); p.ai = null;
    Object.assign(bot, inp);
    race.tick(1 / 120, bot);
    stats.top = Math.max(stats.top, p.u);
    for (const e of race.events) { n[e.type] = (n[e.type] || 0) + 1; }
    race.events.length = 0;
    for (const c of race.cars) if (![c.x, c.y, c.z, c.u, c.v, c.r, c.heading].every(Number.isFinite)) { check(false, 'non-finite state for ' + c.name); race.done = true; }
  }
  console.log('  time', race.time.toFixed(1), 'laps', race.lapTimes.map((x) => x.toFixed(2)).join(' '), 'place', race.place, 'top km/h', (stats.top * 3.6).toFixed(0), 'spread', (race.order()[0].dist - race.order().at(-1).dist).toFixed(0) + 'm');
  console.log('  events', JSON.stringify(n));
  check((n.wreck || 0) < 20, 'too many wrecks'); check((n.wall || 0) < 30, 'too many wall hits');
  check(race.lapTimes.length === cfg.laps, 'player did not finish');
}

// Vehicle response checks on a straight.
const t = new Track(TRACKS[2]);
for (const spec of CARS) {
  const { Vehicle } = await import('../src/physics.js');
  const c = new Vehicle(spec, t, 0); c.reset(20, 0);
  const inp = { steer: 0, gas: 1, brake: 0, drift: false, nitro: false };
  let t100 = 0, t200 = 0, T = 0;
  t.ramps = [];
  while (T < 11 && c.u < 200 / 3.6) { c.step(1 / 120, inp); T += 1 / 120; if (!t100 && c.u > 27.8) t100 = T; }
  t200 = T;
  const x0 = c.s; const v0 = c.u; inp.gas = 0; inp.brake = 1; while (c.u > 1) c.step(1 / 120, inp);
  const stop = t.gap(c.s, x0);
  c.reset(20, 0); c.u = 50; inp.gas = 1; inp.brake = 0; inp.steer = 1; let ay = 0;
  for (let i = 0; i < 60; i++) { c.step(1 / 120, inp); ay = Math.max(ay, Math.abs(c.u * c.r)); }
  c.reset(20, 0); c.u = 50; inp.drift = true; let slip = 0;
  for (let i = 0; i < 50; i++) { c.step(1 / 120, inp); slip = Math.max(slip, Math.abs(c.slip)); }
  console.log(spec.id.padEnd(9), `0-100 ${t100.toFixed(2)}s  0-200 ${t200.toFixed(2)}s  200-0 ${stop.toFixed(0)}m  corner ${(ay / 9.81).toFixed(2)}g  drift ${(slip * 57.3).toFixed(0)}deg`);
  check(t100 > 1.2 && t100 < 3.5, '0-100'); check(slip > 0.25 && slip < 0.8, 'drift angle');
}
console.log(failed ? failed + ' checks failed' : 'All checks passed');
process.exit(failed ? 1 : 0);
