// Approximates a person on a keyboard: on/off steering, 0.2 s reaction delay, late braking, no racing line.
import { Track } from '../src/track.js';
import { TRACKS, CARS } from '../src/config.js';
import { Race } from '../src/race.js';

let failed = 0;
const only = process.argv[2];
for (const cfg of TRACKS.filter((t) => !only || t.id === only)) for (const [level, assist] of [[0, 0.35], [1, 0.35], [1, 0.6], [2, 0.35]]) {
  const t = new Track(cfg), race = new Race(t, level % CARS.length, { level, assist }), c = race.player, queue = [], n = {};
  const live = { steer: 0, gas: 1, brake: 0, drift: false, nitro: false }; let hold = 0, next = 0;
  while (race.time < 300 && !race.done) {
    if (race.time > next) {
      next = race.time + 0.1;
      const s = c.s + 12 + c.u * 0.55, q = t.point(s, Math.max(-5, Math.min(5, c.lat * 0.5))), a = Math.atan2(q.x - c.x, q.z - c.z) - c.heading, err = -Math.atan2(Math.sin(a), Math.cos(a));
      const bend = Math.abs(t.at(c.s + c.u * 0.9).k), dead = 0.035;
      queue.push([race.time + 0.2, { steer: err > dead ? 1 : err < -dead ? -1 : 0, drift: Math.abs(err) > 0.14 && bend > 0.004, brake: bend > 0.0085 && c.u > 62 ? 1 : 0, gas: 1, nitro: bend < 0.002 && c.nitro > 45 && !c.boost }]);
    }
    while (queue.length && queue[0][0] <= race.time) Object.assign(live, queue.shift()[1]);
    race.tick(1 / 120, live);
    for (const e of race.events) if (e.data?.car === c) n[e.type] = (n[e.type] || 0) + 1;
    race.events.length = 0;
  }
  const ok = race.done && (n.wreck || 0) <= 6 && (n.wall || 0) <= 30; if (!ok) failed++;
  console.log(cfg.id.padEnd(8), `level ${level} assist ${assist}`, ok ? 'ok  ' : 'FAIL', `place ${race.place}  laps ${race.lapTimes.map((x) => x.toFixed(1)).join(' ')}  walls ${n.wall || 0}  wrecks ${n.wreck || 0}  drifts ${n.drift || 0}  takedowns ${race.takedowns}`);
}
console.log(failed ? failed + ' checks failed' : 'All checks passed');
process.exit(failed ? 1 : 0);
