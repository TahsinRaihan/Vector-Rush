// Application controller: loading, garage, race loop, interface, settings, and adaptive quality.
import * as T from 'three';
import { CARS, TRACKS, RIVAL_PAINTS } from './config.js';
import { setAnisotropy } from './assets.js';
import { CarModel } from './carModel.js';
import { Reflections } from './reflections.js';
import { Showroom } from './showroom.js';
import { Track } from './track.js';
import { Race } from './race.js';
import { World } from './world.js';
import { Post } from './post.js';
import { Effects } from './fx.js';
import { RaceCamera } from './camera.js';
import { Sound } from './audio.js';
import { Input, isTouch } from './input.js';
import { NITRO } from './physics.js';

const $ = (id) => document.getElementById(id);
const QUALITY = {
  low: { shadow: 0, msaa: 0, bloom: false, terrain: 14, trees: 1300, pixels: 0.75e6, smoke: 0.4 },
  medium: { shadow: 1024, msaa: 2, bloom: true, terrain: 11, trees: 3000, pixels: 1.2e6, smoke: 0.7 },
  high: { shadow: 2048, msaa: 4, bloom: true, terrain: 8.5, trees: 6000, pixels: 2.1e6, smoke: 1 },
};
const PAINTS = [0xb80a0e, 0x0a2f8f, 0x5fbf0a, 0xe06a00, 0x9aa0a8, 0xe8e9eb, 0x0d0e11, 0xd8b400, 0x4a1691, 0x0a7f86];
const CONTROLS = [['Steer', 'A / D or arrow keys'], ['Accelerate', 'W or Up'], ['Brake', 'S or Down'], ['Drift', 'Tap or hold Space while steering'], ['Nitro', 'Shift, E or N'], ['Camera', 'C'], ['Pause', 'Esc'], ['Sound', 'M'], ['Reset car', 'R'], ['Gamepad', 'Stick, triggers, A nitro, X or RB drift']];
const TOUCH = [['Steer', 'Slide on the left pad, or tilt'], ['Accelerate', 'Automatic'], ['Drift', 'Hold Drift while steering'], ['Brake', 'Hold Drift while straight'], ['Nitro', 'Tap Nitro']];
const TIPS = [['Hold a drift', 'Keep steering into the slide; steer out to exit'], ['Switch sides', 'Hold Drift and flick the other way'], ['Perfect nitro', 'Press again as the white marker is reached'], ['Shockwave', 'Press twice quickly with a full tank'], ['Takedown', 'Ram a rival while boosting']];
const clock = (t) => { if (!Number.isFinite(t)) return '--:--.--'; const c = Math.floor(t * 100); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
const ordinal = (n) => n + (['', 'st', 'nd', 'rd'][n] || 'th');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('vr.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('vr.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } } };

class Game {
  async init() {
    const touch = isTouch(); document.body.classList.toggle('touch', touch);
    this.settings = { quality: 'auto', sound: true, auto: touch, tilt: false, level: 1, sens: 1, rumble: true, ...store.get('settings', {}) };
    this.car = store.get('car', 0) % CARS.length; this.trackId = store.get('track', 0) % TRACKS.length; this.paints = store.get('paints', {}); this.best = store.get('best', {});
    const r = (this.renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.info.autoReset = true; setAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
    $('view').addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.fail('The graphics driver was reset. Reload the page to continue.'); });
    this.post = new Post(r); this.sound = new Sound(); this.sound.on = this.settings.sound; this.input = new Input(this.settings); this.camera = new RaceCamera(); this.scale = 1; this.frames = { n: 0, t: 0 };
    this.bar(0.15); this.room = new Showroom(r); this.reflections = new Reflections(r); await Promise.all([this.room.select(this.car, this.paint(this.car)), document.fonts.load('italic 800 20px "Barlow Condensed"')]); this.bar(0.85);
    this.applyQuality(); this.bind(); this.garage(); this.last = performance.now(); r.setAnimationLoop((t) => this.frame(t)); this.bar(1); setTimeout(() => $('load').classList.add('done'), 120);
  }

  bar(v, text = 'Loading') { $('bar').style.width = v * 100 + '%'; $('load-text').textContent = text; }
  fail(text) { $('load').classList.remove('done'); $('load-text').textContent = text; }

  get quality() {
    if (this.settings.quality !== 'auto') return this.settings.quality;
    if (this._auto) return this._auto; const g = this.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'), name = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '';
    return (this._auto = /swiftshader|llvmpipe|software/i.test(name) || (navigator.deviceMemory || 8) <= 3 ? 'low' : isTouch() || /intel|mali|adreno/i.test(name) ? 'medium' : 'high');
  }
  applyQuality() { this.q = QUALITY[this.quality]; this.post.configure(this.q); this.scale = 1; this.resize(); }
  resize() { const w = innerWidth, h = innerHeight, k = Math.min(devicePixelRatio || 1, Math.sqrt(this.q.pixels / (w * h))) * this.scale; this.renderer.setPixelRatio(1); this.renderer.setSize(Math.round(w * k), Math.round(h * k), false); this.post.size(Math.round(w * k), Math.round(h * k)); this.h = Math.round(h * k); this.camera.cam.aspect = w / h; }

  bind() {
    addEventListener('resize', () => this.resize()); for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, () => this.sound.unlock(), { capture: true });
    addEventListener('blur', () => this.state === 'race' && this.pause()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'race') this.pause(); this.sound.ctx?.suspend(); } else this.sound.ctx?.resume(); });
    this.input.actions.key = (k) => this.key(k); const click = (id, f) => ($(id).onclick = () => { this.sound.event('click'); f(); });
    click('prev', () => this.pick(-1)); click('next', () => this.pick(1)); click('b-race', () => this.start()); click('b-pause', () => this.pause()); click('b-help', () => this.help()); click('b-settings', () => this.options());
    const v = $('view'); let drag = null; v.addEventListener('pointerdown', (e) => { if (this.state === 'garage') { drag = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); } }); v.addEventListener('pointermove', (e) => { if (drag) { this.room.orbit(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY]; } }); v.addEventListener('lostpointercapture', () => (drag = null));
    $('tracks').replaceChildren(...TRACKS.map((t, i) => { const b = document.createElement('button'), tr = new Track(t), pts = tr.p.filter((_, k) => k % 12 === 0), xs = pts.map((p) => -p[0]), zs = pts.map((p) => -p[2]), x = Math.min(...xs), z = Math.min(...zs), w = Math.max(...xs) - x, h = Math.max(...zs) - z, k = 90 / Math.max(w, h); b.className = 'track'; b.innerHTML = `<b>${t.name}</b><small>${t.sub}</small><small class="best"></small><svg viewBox="0 0 100 100"><path d="M${pts.map((p, j) => `${(5 + (xs[j] - x) * k + (90 - w * k) / 2).toFixed(1)} ${(5 + (zs[j] - z) * k + (90 - h * k) / 2).toFixed(1)}`).join('L')}Z"/></svg>`; b.onclick = () => { this.trackId = i; this.sound.event('click'); this.refresh(); }; return b; }));
    $('paints').replaceChildren(...PAINTS.map((c) => { const b = document.createElement('button'); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.setAttribute('aria-label', 'Paint ' + b.style.background); b.onclick = () => { this.paints[CARS[this.car].id] = c; store.set('paints', this.paints); this.room.current?.setPaint(c); this.refresh(); }; return b; }));
  }

  key(k) {
    if (k === 'KeyM') { this.set('sound', !this.settings.sound); return; }
    if (this.state === 'garage' && $('modal').hidden) { if (k === 'ArrowLeft') this.pick(-1); else if (k === 'ArrowRight') this.pick(1); else if (k === 'Enter' && document.activeElement === document.body) this.start(); }
    else if (this.state === 'race') { if (k === 'Escape' || k === 'KeyP') this.pause(); else if (k === 'KeyC') this.camera.next(); else if (k === 'KeyR' && this.race.time > 1 && !this.race.done && this.race.player.wreck <= 0) { this.race.player.respawn(); this.race.player.u = 15; } }
    else if (this.state === 'pause' && k === 'Escape') this.resume(); else if (this.state === 'garage' && k === 'Escape') this.close();
  }
  set(k, v) { this.settings[k] = v; store.set('settings', this.settings); this.sound.on = this.settings.sound; document.body.classList.toggle('tilt', this.settings.tilt && isTouch()); }

  garage() { this.state = 'garage'; this.unload(); $('hud').hidden = $('modal').hidden = true; $('garage').hidden = false; this.set('tilt', this.settings.tilt); this.pick(0); }
  pick(d) { this.car = (this.car + d + CARS.length) % CARS.length; store.set('car', this.car); this.room.select(this.car, this.paint(this.car)).then(() => this.room.prefetch(this.car)).catch(() => this.say('Car could not be loaded')); this.refresh(); }
  paint(i) { return this.paints[CARS[i].id] ?? CARS[i].paint; }
  refresh() {
    const c = CARS[this.car]; store.set('track', this.trackId); $('make').textContent = c.make; $('model').textContent = c.name; $('tag').textContent = c.tag; const S = [['Top speed', c.top + ' km/h', (c.top - 290) / 120], ['Acceleration', c.accel, (c.accel - 80) / 20], ['Handling', c.grip, (c.grip - 80) / 20], ['Nitro', c.nitro, (c.nitro - 80) / 20]];
    if (!$('stats').children.length) $('stats').innerHTML = S.map(() => '<div class="stat"><span></span><div><i></i></div><b></b></div>').join(''); S.forEach(([n, v, f], i) => { const e = $('stats').children[i]; e.children[0].textContent = n; e.children[2].textContent = v; e.querySelector('i').style.width = f * 100 + '%'; });
    [...$('tracks').children].forEach((b, i) => { b.classList.toggle('on', i === this.trackId); b.setAttribute('aria-pressed', i === this.trackId); b.querySelector('.best').textContent = 'Best lap ' + clock(this.best[TRACKS[i].id] ?? NaN); }); const p = this.paint(this.car); [...$('paints').children].forEach((b, i) => b.classList.toggle('on', PAINTS[i] === p));
  }

  panel(title, body, actions) {
    $('panel').innerHTML = `<h2>${title}</h2>${body}<div class="actions"></div>`; $('panel').querySelector('.actions').replaceChildren(...actions.map(([t, f]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { this.sound.event('click'); f(); }; return b; })); $('modal').hidden = false; $('panel').scrollTop = 0; $('panel').querySelector('.actions button').focus({ preventScroll: true });
  }
  close() { $('modal').hidden = true; document.activeElement?.blur(); }
  lines(a) { return a.map(([k, v]) => `<div class="line"><span>${k}</span><b>${v}</b></div>`).join(''); }
  help(back = () => this.close()) { this.panel('Controls', this.lines([...(isTouch() ? TOUCH : CONTROLS), ...TIPS]), [['Done', back]]); }
  options(back = () => this.close()) {
    const rows = [['quality', 'Graphics', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]], ['level', 'Rivals', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]], ['sens', 'Steering response', [[0.75, 'Smooth'], [1, 'Normal'], [1.35, 'Sharp']]], ['rumble', 'Vibration', [[true, 'On'], [false, 'Off']]], ['sound', 'Sound', [[true, 'On'], [false, 'Off']]], ['auto', 'Automatic throttle', [[true, 'On'], [false, 'Off']]], ...(isTouch() ? [['tilt', 'Steering', [[false, 'Buttons'], [true, 'Tilt']]]] : [])];
    this.panel('Settings', rows.map(([k, n, o], i) => `<div class="line set"><span>${n}</span><div class="seg">${o.map(([v, t], j) => `<button data-i="${i}" data-j="${j}" class="${this.settings[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`).join(''), [['Done', back]]);
    $('panel').querySelectorAll('.seg button').forEach((b) => (b.onclick = async () => { const [k, , o] = rows[b.dataset.i], v = o[b.dataset.j][0]; if (k === 'tilt' && v && !(await this.input.enableTilt())) return; this.set(k, v); if (k === 'quality') this.applyQuality(); this.sound.event('click'); b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }));
  }

  async start() {
    if (this.busy) return; this.busy = true; this.close(); this.state = 'loading'; this.sound.unlock();
    if (isTouch() && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* optional */ } }
    $('load').classList.remove('done'); const cfg = TRACKS[this.trackId]; this.bar(0.05, cfg.name); await new Promise((r) => setTimeout(r, 60));
    try {
      const key = cfg.id + this.quality; if (this.world?.key !== key) { this.unload(true); const track = new Track(cfg); this.world = await World.create(track, this.q, (v) => this.bar(v, cfg.name)); this.world.key = key; this.world.bake(this.renderer); this.fx = new Effects(this.world.scene, this.world.theme); }
      this.lod = this.quality === 'low' ? 1 : 0; await Promise.all(CARS.map((c, i) => CarModel.load(c, i === this.car ? this.lod : 1)));
      this.begin(); this.renderer.compile(this.world.scene, this.camera.cam); this.bar(1, cfg.name); this.last = performance.now(); setTimeout(() => $('load').classList.add('done'), 60);
    } catch (e) { console.error(e); this.fail('This circuit could not be loaded. Check your connection and reload.'); } finally { this.busy = false; }
  }

  begin() {
    const w = this.world; this.clearCars(); this.race = new Race(w.track, this.car, { assist: isTouch() ? 0.6 : 0.35, level: this.settings.level }); for (const b of w.track.bottles) b.taken = 0;
    this.models = this.race.cars.map((c, i) => { const m = new CarModel(c.spec, { lod: i ? 1 : this.lod, reflect: !i && this.quality === 'high', lights: !!w.theme.night, color: i ? RIVAL_PAINTS[i - 1] : this.paint(this.car) }); w.scene.add(m.root); return m; });
    this.race.player.sens = this.settings.sens; this.reflections.reset(this.quality === 'high'); this.camera.reset(); this.time = 0; this.slow = 0; this.flash = [0, 0, 0, 0]; this.state = 'race'; this.input.clear(); $('garage').hidden = $('modal').hidden = true; $('hud').hidden = false; $('msg').replaceChildren(); $('count').replaceChildren(); this.mapPath = null; this.finishAt = 0; const u = this.post.u; u.exposure.value = w.theme.exposure; u.tone.value.set(...w.theme.tone); u.sat.value = 1.12;
  }
  clearCars() { this.models?.forEach((m) => m.dispose()); this.models = null; }
  unload(full) { this.clearCars(); if (full && this.world) { this.world.dispose(); this.fx = null; this.world = null; } this.race = null; }

  pause() { if (this.state !== 'race') return; this.state = 'pause'; this.input.clear(); const b = () => { this.menu(); }; this.menu(); }
  menu() { this.panel('Paused', '', [['Resume', () => this.resume()], ['Restart', () => this.begin()], ['Settings', () => this.options(() => this.menu())], ['Controls', () => this.help(() => this.menu())], ['Garage', () => this.garage()]]); }
  resume() { this.close(); this.race.player.sens = this.settings.sens; this.state = 'race'; this.last = performance.now(); }

  results() {
    this.state = 'results'; const r = this.race, o = r.order(), lap = Math.min(...r.lapTimes), id = r.track.cfg.id, record = lap < (this.best[id] ?? Infinity); if (record) { this.best[id] = lap; store.set('best', this.best); } $('hud').hidden = true; const t0 = r.player.finish;
    this.panel(r.place === 1 ? 'You won' : `Finished ${ordinal(r.place)}`, o.map((c, i) => `<div class="line ${c.index ? '' : 'me'}"><span>${i + 1}&ensp;${c.name}&ensp;${c.spec.make} ${c.spec.name}</span><b>${c === r.player ? clock(t0) : c.finish && c.finish < t0 ? '-' + (t0 - c.finish).toFixed(2) : c.finish ? '+' + (c.finish - t0).toFixed(2) : ''}</b></div>`).join('') + this.lines([['Best lap' + (record ? ', new record' : ''), clock(lap)], ['Takedowns', r.takedowns]]), [['Race again', () => this.begin()], ['Garage', () => this.garage()]]);
  }

  say(text, sub = '', color = '#fff') { const d = document.createElement('div'); d.textContent = text; d.style.color = color; if (sub) { const s = document.createElement('small'); s.textContent = sub; d.append(s); } $('msg').replaceChildren(d); }
  tint(r, g, b, a) { this.flash = [r, g, b, a]; }

  events() {
    const S = this.sound, cam = this.camera, R = this.race;
    for (const { type, data: d } of R.events) {
      if (type === 'count' || type === 'go') { S.event(type); const s = document.createElement('span'); s.textContent = type === 'go' ? 'GO' : d; $('count').replaceChildren(s); continue; }
      if (type === 'takedown') { this.say('TAKEDOWN', `${d.name} wrecked, nitro +30`, '#ff5a3c'); S.event('reward'); this.slow = 0.55; cam.shake = 0.8; continue; }
      if (type === 'bottle') { S.event('pickup'); this.tint(0.3, 0.7, 1.6, 0.35); continue; } if (type === 'draft') { this.say('SLIPSTREAM'); continue; }
      if (type === 'lap') { if (d.left > 0) this.say(d.left === 1 ? 'FINAL LAP' : `${d.left} LAPS LEFT`, clock(d.time)); continue; } if (type === 'finish') { this.say(d === 1 ? 'VICTORY' : ordinal(d).toUpperCase() + ' PLACE'); S.event('reward'); this.finishAt = 3; continue; }
      if (type === 'contact') { const p = R.player; if (d.a === p || d.b === p) { S.event('hit', d.force); cam.shake = Math.min(1, 0.25 + d.force * 0.05); } this.fx.sparks((d.a.x + d.b.x) / 2, d.a.y + 0.6, (d.a.z + d.b.z) / 2, d.a.u * Math.sin(d.a.heading), d.a.u * Math.cos(d.a.heading), Math.min(26, 5 + d.force * 2)); continue; }
      const c = d.car, me = c === R.player, v = d.data; if (type === 'wreck') { this.fx.burst(c.x, c.y, c.z, c.u * Math.sin(c.heading), c.u * Math.cos(c.heading)); if (me) { S.event('crash'); cam.shake = 1; cam.orbit = 0; this.slow = 1.15; this.say('WRECKED', v.by ? `by ${v.by.name}` : ''); } else if (Math.abs(R.track.gap(c.s, R.player.s)) < 60) S.event('hit', 14); }
      if (type === 'bounce') this.fx.sparks(c.x, c.y + 0.1, c.z, c.u * Math.sin(c.heading) * 0.4, c.u * Math.cos(c.heading) * 0.4, 16);
      if (!me) continue;
      if (type === 'nitro') { S.event('nitro', v); cam.shake = Math.max(cam.shake, 0.3 + v * 0.15); if (v > 1) this.say(NITRO[v].name, '', v === 3 ? '#c78bff' : '#ff8a3c'); this.tint(...(v === 3 ? [1.1, 0.5, 1.9] : v === 2 ? [1.8, 0.8, 0.4] : [0.4, 0.9, 1.8]), 0.2); }
      else if (type === 'shift') S.event('shift', v); else if (type === 'wall') { S.event('hit', v); cam.shake = Math.min(1, 0.3 + v * 0.03); } else if (type === 'launch') { if (v) S.event('nitro', 1); }
      else if (type === 'land') { S.event('land'); cam.shake = Math.min(0.9, 0.3 + v.impact * 0.04); if (v.gain) this.say(v.stunt === 'barrel' ? (v.turns > 1 ? 'DOUBLE BARREL ROLL' : 'BARREL ROLL') : v.stunt === 'spin' ? 'FLAT SPIN' : 'BIG AIR', `nitro +${v.gain}`, '#7fd0ff'); }
      else if (type === 'driftEnd' && v > 1.4) this.say(v > 3.2 ? 'PERFECT DRIFT' : 'GREAT DRIFT', `${v.toFixed(1)} s, nitro earned`);
      const buzz = { drift: [0.25, 0.1, 60], nitro: [0.5, 0.8, 220], shift: [0.15, 0.3, 45], wall: [1, 0.6, 180], land: [0.8, 0.5, 140], wreck: [1, 1, 500] }[type]; if (buzz && this.settings.rumble) this.input.rumble(...buzz);
    }
    R.events.length = 0;
  }

  hud() {
    const R = this.race, c = R.player, put = (e, v) => { if (e.textContent !== v) e.textContent = v; }; const pos = R.done ? R.place : R.order().indexOf(c) + 1; put($('h-pos').firstChild, String(pos)); put($('h-pos').lastChild, '/' + R.cars.length); put($('h-lap'), `Lap ${Math.min(R.laps, R.lapTimes.length + 1)} of ${R.laps}`); put($('h-time'), clock(Math.max(0, c.finish || R.time)));
    put($('speed'), String(Math.round(c.speed * 3.6))); put($('gear'), c.u < -0.5 ? 'R' : String(c.gear)); const rpm = $('rpm'); rpm.style.strokeDasharray = `${c.rpm * 100} 200`; rpm.classList.toggle('red', c.rpm > 0.9);
    const dr = $('drift'), on = c.drift && c.driftTime > 0.25 && c.wreck <= 0; dr.classList.toggle('on', !!on); if (on) { put(dr.firstChild, c.driftTime.toFixed(1) + ' s'); put(dr.lastChild, Math.round(Math.abs(c.slip) * 57.3) + '° drift'); }
    const n = $('nitro'); n.className = c.boost > 1 ? 'b' + c.boost : c.nitro > 97 ? 'full' : ''; n.children[0].style.transform = `scaleX(${c.nitro / 100})`; const e = n.children[1]; if (c.boost === 1 && c.boostTime < 1.05) { const at = c.nitro - (0.8 - c.boostTime) * NITRO[1].use; e.style.display = 'block'; e.style.left = Math.max(0, at - 5.5) + '%'; e.style.opacity = c.boostTime > 0.55 ? 1 : 0.45; } else e.style.display = 'none';
    const m = $('map').getContext('2d'); if (!this.mapPath) { const P = R.track.p; let a = 1e9, b = -1e9, d = 1e9, f = -1e9; for (const p of P) { a = Math.min(a, -p[0]); b = Math.max(b, -p[0]); d = Math.min(d, -p[2]); f = Math.max(f, -p[2]); } const k = 260 / Math.max(b - a, f - d); this.mapAt = (x, z) => [150 + (-x - (a + b) / 2) * k, 150 + (-z - (d + f) / 2) * k]; this.mapPath = new Path2D(); P.forEach((p, i) => i % 6 || this.mapPath[i ? 'lineTo' : 'moveTo'](...this.mapAt(p[0], p[2]))); this.mapPath.closePath(); }
    m.clearRect(0, 0, 300, 300); m.lineJoin = 'round'; m.lineWidth = 13; m.strokeStyle = 'rgba(6,9,13,.6)'; m.stroke(this.mapPath); m.lineWidth = 6; m.strokeStyle = 'rgba(255,255,255,.85)'; m.stroke(this.mapPath); for (let i = R.cars.length - 1; i >= 0; i--) { const o = R.cars[i], [x, y] = this.mapAt(o.x, o.z); m.beginPath(); m.arc(x, y, i ? 7 : 11, 0, 7); m.fillStyle = i ? '#1c222b' : '#ff3b2f'; m.fill(); m.lineWidth = 2.5; m.strokeStyle = '#fff'; m.stroke(); }
  }

  frame(now) {
    const raw = Math.min(0.1, Math.max(0.0005, (now - this.last) / 1000)); this.last = now; const u = this.post.u;
    if (this.state === 'garage') { this.room.update(raw, innerWidth, innerHeight); u.blur.value = 0; u.exposure.value = 0.95; u.tone.value.set(1, 1, 1); u.tint.value.w = 0; u.sat.value = 1.05; this.post.render(this.room.scene, this.room.cam, raw); this.sound.update(null, false); return; }
    if (!this.race || !this.models || this.state === 'loading') return;
    if (this.state === 'pause') { this.sound.update(null, false); if (this.painted) return; }
    const live = this.state !== 'pause'; this.painted = !live; this.slow = Math.max(0, this.slow - raw); const dt = live ? raw * (this.slow > 0 ? 0.32 : 1) : 0.00001;
    if (live) { this.time += dt; const a = this.race.update(dt, this.input.read()); this.events(); const p = this.race.player; this.race.cars.forEach((c, i) => { const m = this.models[i], near = Math.abs(this.race.track.gap(c.s, p.s)) < 130; m.root.visible = Math.abs(this.race.track.gap(c.s, p.s)) < 650; m.update(c, dt, a, this.time); if (near) this.fx.car(c, m, dt * this.q.smoke, near); }); this.fx.update(dt, this.h); }
    const c = this.race.player, m = this.models[0]; this.camera.update(this.race, m, dt, this.time, live ? raw : 0.00001); m.body.visible = this.camera.mode !== 2 || c.wreck > 0 || c.finish > 0 || this.race.time < -0.6; for (const w of m.wheels) w.visible = m.body.visible;
    const eye = this.camera.cam.position; for (let i = 1; i < this.models.length; i++) { const o = this.models[i].root; if (o.visible && eye.distanceToSquared(o.position) < 9) o.visible = false; }
    this.world.update(this.time, this.camera.cam, c, m); if (live) this.reflections.update(this.world.scene, m.root); if (this.state === 'race') this.hud();
    const f = this.flash; f[3] = Math.max(0, f[3] - raw * 1.4); u.tint.value.set(...f); const sp = Math.max(0, (c.u - 48) / 62); u.blur.value += ((c.wreck > 0 || c.finish ? 0 : sp * 0.35 + (c.boost ? 0.28 + c.boost * 0.12 : 0)) - u.blur.value) * Math.min(1, raw * 6);
    this.post.render(this.world.scene, this.camera.cam, raw); this.sound.update(this.race, live && this.state === 'race'); if (this.finishAt > 0 && (this.finishAt -= raw) <= 0) this.results(); if (live) this.adapt(raw);
  }

  // Lowers render resolution when the frame rate drops and restores it when there is headroom.
  adapt(dt) { const f = this.frames; f.n++; f.t += dt; if (f.n < 75) return; const ms = (f.t / f.n) * 1000; f.n = f.t = 0; this.ms = ms; const next = Math.min(1, Math.max(0.55, this.scale + (ms > 26 ? -0.12 : ms > 19.5 ? -0.06 : ms < 17.2 ? 0.03 : 0))); if (Math.abs(next - this.scale) > 0.001) { this.scale = next; this.resize(); } }
}

const game = new Game(); window.game = game;
game.init().catch((e) => { console.error(e); game.fail(document.createElement('canvas').getContext('webgl2') ? 'The game could not be loaded. Check your connection and reload.' : 'Vector Rush needs a browser with WebGL 2.'); });
