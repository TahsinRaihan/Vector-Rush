// Visible circuit: road surface, barriers, scenery, ramps, pickups, and lighting for each theme.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { texture } from './assets.js';
import { makeSky } from './sky.js';
import { Track } from './track.js';

const { clamp, smoothstep, lerp } = T.MathUtils;

export const THEMES = {
  city: {
    sky: ['dusk', { gain: 0.13, tint: 0xa9b2e8, stars: 0.8, saturate: 1, ground: 0x05070d }], az: 0.6038, el: 32, sun: 0x8fa6ff, sunPower: 0.8, env: 1.35,
    fog: 0x1d2547, density: 0.0021, wet: 1, night: 1, kerb: 0, exposure: 1.75, tone: [1.0, 0.99, 1.06],
  },
  mountain: {
    sky: ['sunset', { gain: 0.3, tint: 0xffe6cf, saturate: 1.35, ground: 0x57443e }], az: 0.6047, el: 13, sun: 0xffc08a, sunPower: 6.2, env: 2.0,
    fog: 0xa98f8c, density: 0.001, glow: [1.5, 0.72, 0.3], wet: 0, night: 0, kerb: 0, exposure: 1.7, tone: [1.03, 1.0, 0.95],
  },
  coast: {
    sky: ['day', { gain: 0.95, tint: 0xffffff, saturate: 1.2, ground: 0x6d8494 }], az: 0.595, el: 47, sun: 0xfff1dc, sunPower: 4.6, env: 0.9,
    fog: 0xa9c3dc, density: 0.0006, glow: [0.35, 0.3, 0.2], wet: 0, night: 0, kerb: 1, exposure: 1.2, tone: [1.02, 1.01, 1.0],
  },
};

const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
function canvas(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
const fbm = (x, y, o = 5) => { let s = 0, a = 0.5; while (o--) { s += a * noise(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s; };
const ridge = (x, y, o = 5) => { let s = 0, a = 0.55; while (o--) { const n = 1 - Math.abs(noise(x, y) * 2 - 1); s += a * n * n; x = x * 2.1 + 3.1; y = y * 2.1 + 7.7; a *= 0.46; } return s; };

// Haze that brightens toward the sun.
const scatter = (sh, world) => {
  Object.assign(sh.uniforms, { sunD: { value: world.sunDir }, sunG: { value: new T.Vector3(...(world.theme.glow || [0, 0, 0])) } });
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 sunD,sunG;').replace('#include <fog_fragment>', `float fF=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);vec3 fD=normalize((vec4(-vViewPosition,0.)*viewMatrix).xyz);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+sunG*pow(max(dot(fD,sunD),0.),6.),fF);`);
};

export class World {
  static async create(track, quality, progress = () => {}) {
    const w = new World(); w.track = track; w.quality = quality; w.theme = THEMES[track.cfg.theme]; w.kind = track.cfg.theme;
    await w.build(progress);
    return w;
  }

  async build(progress) {
    const th = this.theme, s = (this.scene = new T.Scene()), tick = async (v) => { progress(v); await new Promise((r) => setTimeout(r, 0)); };
    this.uniforms = { time: { value: 0 } };
    this.dome = await makeSky(...th.sky); s.add(this.dome);
    s.fog = new T.FogExp2(th.fog, th.density);
    const names = ['asphalt', 'concrete', ...(this.kind === 'city' ? [] : ['grass', 'rock']), ...(this.kind === 'coast' ? ['sand'] : [])];
    this.tex = {};
    await Promise.all(names.flatMap((n) => [texture(`tex/${n}_c.webp`, { srgb: true }).then((t) => (this.tex[n] = t)), texture(`tex/${n}_n.webp`).then((t) => (this.tex[n + 'N'] = t))]));
    if (this.kind !== 'city') this.tex.trees = await texture('tex/trees.webp', { srgb: true, repeat: false });
    await tick(0.35);
    this.lights();
    this.road();
    this.barriers();
    this.ramps();
    this.bottles();
    this.gantry();
    await tick(0.55);
    if (this.kind === 'city') this.city(); else { this.terrain(); await tick(0.75); this.trees(); if (this.kind === 'coast') this.coast(); else { this.rocks(); this.grass(); } }
    await tick(0.9);
  }

  lights() {
    const th = this.theme, s = this.scene, az = (th.az - 0.5) * Math.PI * 2, el = (th.el * Math.PI) / 180;
    this.sunDir = new T.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const sun = (this.sun = new T.DirectionalLight(th.sun, th.sunPower));
    sun.castShadow = this.quality.shadow > 0;
    const c = sun.shadow.camera, R = 46; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 260;
    sun.shadow.mapSize.setScalar(this.quality.shadow || 512); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.5;
    s.add(sun, sun.target);
    if (th.night) {
      const l = (this.lamp = new T.PointLight(0xffd2a0, 0, 26, 1.6)); s.add(l);
      const h = (this.beam = new T.SpotLight(0xdfeaff, 420, 95, 0.42, 0.75, 1.5)); s.add(h, h.target);
    }
  }

  // Road-space to world-space vertex. dy is height above the road surface.
  vertex(i, lat, dy, out, o) {
    const t = this.track, k = i % t.n, p = t.p[k], r = t.r[k], b = clamp(lat, -t.half - 1, t.half + 1);
    out[o] = p[0] + r[0] * lat; out[o + 1] = p[1] - t.bank[k] * b + dy; out[o + 2] = p[2] + r[1] * lat;
  }

  // Extrudes a [lateral, height] profile along the circuit. Each profile segment keeps a hard edge.
  sweep(profile, { from = 0, to = this.track.n, uv = (s, d) => [s, d], step = 1, extra } = {}) {
    const rows = Math.floor((to - from) / step) + 1, segs = profile.length - 1, pos = new Float32Array(rows * segs * 6), uvs = new Float32Array(rows * segs * 4), idx = [], ex = extra ? new Float32Array(rows * segs * 4) : null;
    let d = 0;
    for (let j = 0; j < segs; j++) {
      const [a, ay] = profile[j], [b, by] = profile[j + 1], len = Math.hypot(b - a, by - ay);
      for (let i = 0; i < rows; i++) {
        const v = (j * rows + i) * 2, q = from + i * step, s = q * this.track.ds;
        this.vertex(q, a, ay, pos, v * 3); this.vertex(q, b, by, pos, v * 3 + 3);
        uvs.set(uv(s, d, a, ay), v * 2); uvs.set(uv(s, d + len, b, by), v * 2 + 2);
        if (ex) { const e = extra(q % this.track.n); ex.set([...e, ...e], v * 2); }
        if (i < rows - 1) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
      d += len;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uvs, 2));
    if (ex) g.setAttribute('extra', new T.BufferAttribute(ex, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  mesh(g, m, { receive = true, cast = false } = {}) { const o = new T.Mesh(g, m); o.receiveShadow = receive; o.castShadow = cast; o.matrixAutoUpdate = false; this.scene.add(o); return o; }

  // Mirrors a right-hand profile to both sides.
  both(profile, mat, opts = {}) {
    const left = profile.map(([a, y]) => [-a, y]).reverse();
    this.mesh(mergeGeometries([this.sweep(profile, opts), this.sweep(left, opts)]), mat, opts);
  }

  instances(geo, mat, list, { cast = false, receive = false } = {}) {
    const m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D();
    list.forEach((e, i) => { o.position.set(e.x, e.y, e.z); o.rotation.set(e.rx || 0, e.ry || 0, e.rz || 0, 'YXZ'); o.scale.set(e.sx ?? e.s ?? 1, e.sy ?? e.s ?? 1, e.sz ?? e.s ?? 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (e.c) m.setColorAt(i, e.c); });
    m.castShadow = cast; m.receiveShadow = receive; m.computeBoundingSphere(); this.scene.add(m); return m;
  }

  every(gap, fn) { const n = Math.round(this.track.length / gap), out = []; for (let i = 0; i < n; i++) { const r = fn((i / n) * this.track.length, i); if (r) out.push(...[r].flat()); } return out; }
  place(s, lat, dy = 0) { const q = this.track.point(s, clamp(lat, -this.track.half, this.track.half)), p = { ry: q.heading }; const e = lat - clamp(lat, -this.track.half, this.track.half); p.x = q.x - q.fz * e; p.z = q.z + q.fx * e; p.y = q.y + dy; return p; }

  road() {
    const t = this.track, th = this.theme, H = t.half, prof = []; for (let i = 0; i <= 8; i++) prof.push([-H - 0.5 + ((2 * H + 1) * i) / 8, 0]);
    const g = this.sweep(prof, { uv: (s, d, lat) => [lat, s], extra: (i) => [t.line(i * t.ds), t.k[i]] });
    this.lampGap = t.length / Math.round(t.length / 38);
    const { asphalt, asphaltN } = this.tex, m = new T.MeshStandardMaterial({ map: asphalt, normalMap: asphaltN, normalScale: new T.Vector2(0.55, 0.55), color: new T.Color(2.7, 2.75, 2.9), roughness: 0.88 });
    const mat = new T.Matrix3().setUvTransform(0, 0, 1 / 5, 1 / 5, 0, 0, 0);
    for (const x of [asphalt, asphaltN]) { x.matrixAutoUpdate = false; x.matrix.copy(mat); }
    m.onBeforeCompile = (sh) => {
      scatter(sh, this);
      Object.assign(sh.uniforms, { H: { value: H }, lampGap: { value: this.lampGap }, wet: { value: th.wet }, night: { value: th.night }, kerb: { value: th.kerb }, len: { value: t.length } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 extra;varying vec2 vR;varying vec2 vE;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvR=uv;vE=extra;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vR;varying vec2 vE;uniform float H,lampGap,wet,night,kerb,len;float gWet;
        float sq(float x){return x*x;}float band(float x,float c,float w){float e=fwidth(x)*.8+.004;return (1.-smoothstep(w-e,w+e,abs(x-c)));}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        float big=textureLod(map,vR*vec2(.021,.013),2.).g*70.;float big2=textureLod(map,vR.yx*vec2(.047,.031)+.3,2.).g*70.;
        diffuseColor.rgb*=.72+.3*clamp(big,0.,1.6);
        float rub=exp(-sq((vR.x-vE.x)/1.9))*.42+.16*(exp(-sq((abs(vR.x-vE.x)-.85)/.3)));diffuseColor.rgb*=1.-rub;
        float seam=band(abs(vR.x),H/3.+.35,.025)*.4;diffuseColor.rgb*=1.-seam;
        float wear=.55+.45*smoothstep(.2,.9,texture2D(map,vR*.31).g*45.);
        float ln=band(abs(vR.x),H-.95,.09);float ds=fract(vR.y/12.);ln=max(ln,band(abs(vR.x),H/3.,.075)*step(ds,.36));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.72,.68),ln*wear*.92);
        float kb=kerb*smoothstep(.0028,.005,abs(vE.y))*step(H-.78,abs(vR.x));
        float st=smoothstep(-.06,.06,sin(vR.y*3.14159/1.6));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.55,.02,.02),vec3(.75),st),kb*.95);
        float s0=min(vR.y,len-vR.y);if(s0<1.6){vec2 q=floor(vec2(vR.x/.8,(vR.y<len*.5?vR.y:vR.y-len)/.8));diffuseColor.rgb=mix(vec3(.02),vec3(.8),mod(q.x+q.y,2.));}
        gWet=wet*clamp(smoothstep(.5,1.35,big*.55+big2*.45)*.4+.55,0.,1.);diffuseColor.rgb*=1.-.45*gWet;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor-rub*.25,.1,gWet);')
        .replace('#include <normal_fragment_maps>', 'vec3 nBase=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nBase,.25+gWet*.7));')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(night>.5){float z=(fract(vR.y/lampGap+.5)-.5)*lampGap;float sd=mod(floor(vR.y/lampGap+.5),2.)<.5?1.:-1.;
        float pool=exp(-(z*z/150.+sq(vR.x-sd*H*.45)/70.));totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.87,.72)*pool*2.6;
        vec3 vd=normalize(vViewPosition);float gl=clamp(1.-abs(dot(vd,nBase)),0.,1.);gl*=gl*gl;totalEmissiveRadiance+=vec3(1.,.72,.42)*gWet*gl*exp(-(z*z/420.+sq(vR.x-sd*(H-1.5))/5.))*.75;}`);
    };
    this.mesh(g, m);
  }

  barriers() {
    const H = this.track.half, { concrete, concreteN } = this.tex, uv = (s, d) => [s / 4, d / 4];
    const con = new T.MeshStandardMaterial({ map: concrete, normalMap: concreteN, roughness: 0.85, color: this.kind === 'city' ? 0x8f959c : 0xd2d0cc });
    if (this.kind === 'city') {
      this.both([[H + 0.02, -0.05], [H + 0.2, 0.3], [H + 0.3, 1.0], [H + 0.55, 1.0], [H + 0.6, -2.4]], con, { uv });
      this.both([[H + 0.6, -2.4], [H * 0.5, -3.2], [0, -3.2]], con, { uv, step: 2 });
      const led = new T.MeshBasicMaterial({ color: new T.Color(0.35, 1.5, 3.2) }); led.fog = true;
      this.both([[H + 0.24, 0.84], [H + 0.245, 0.91]], led, { receive: false });
      const rail = new T.MeshStandardMaterial({ color: 0x6d747d, metalness: 0.9, roughness: 0.35 });
      this.both([[H + 0.38, 1.42], [H + 0.42, 1.5], [H + 0.46, 1.42]], rail, { receive: false });
      const post = new T.BoxGeometry(0.07, 0.5, 0.1); this.instances(post, rail, this.every(4, (s) => [-1, 1].map((d) => this.place(s, d * (H + 0.42), 1.22))));
    } else if (this.kind === 'mountain') {
      const steel = new T.MeshStandardMaterial({ color: 0xa3a7ab, metalness: 0.85, roughness: 0.38, side: T.DoubleSide });
      this.both([[H + 0.32, 0.46], [H + 0.18, 0.55], [H + 0.3, 0.64], [H + 0.18, 0.73], [H + 0.32, 0.82]], steel, {});
      this.instances(new T.BoxGeometry(0.14, 1, 0.16), new T.MeshStandardMaterial({ color: 0x4d3a2b, roughness: 0.95 }), this.every(4, (s) => [-1, 1].map((d) => this.place(s, d * (H + 0.42), 0.36))), { cast: this.quality.shadow > 1024 });
      const refl = new T.MeshBasicMaterial({ color: new T.Color(2.4, 0.5, 0.15) }); this.instances(new T.BoxGeometry(0.06, 0.1, 0.02), refl, this.every(16, (s) => [-1, 1].map((d) => this.place(s, d * (H + 0.2), 0.95))));
      this.both([[H + 0.5, 0], [H + 3, -0.25], [H + 18, -6]], new T.MeshStandardMaterial({ map: this.tex.grass, normalMap: this.tex.grassN, color: 0xb9a68e, roughness: 1 }), { uv: (s, d) => [s / 7, d / 7], step: 2 });
    } else {
      const ads = ['VECTOR RUSH', 'AURELIA MOTORS', 'KESTREL', 'VORTEX RACING', 'SOLENNE', 'NOCTURNE LM', 'HALCYON FUEL', 'MERIDIAN TIRES'], cols = [['#d8152b', '#fff'], ['#fff', '#111'], ['#0b2f8a', '#fff'], ['#101215', '#7be01b'], ['#f07a10', '#111'], ['#e9ecef', '#0a1c40'], ['#0f7a5a', '#fff'], ['#f3c80e', '#111']];
      const ad = canvas(4096, 128, (x) => ads.forEach((a, i) => { x.fillStyle = cols[i][0]; x.fillRect(i * 512, 0, 512, 128); x.fillStyle = cols[i][1]; x.font = 'italic 800 66px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(a, i * 512 + 256, 68, 440); }), { repeat: true });
      const wall = new T.MeshStandardMaterial({ map: ad, roughness: 0.55 });
      const n = Math.round(this.track.length / 48), L = this.track.length;
      const R = this.sweep([[H + 0.1, 0], [H + 0.12, 1.05]], { uv: (s, d, a, y) => [(-s / L) * n, y / 1.05] }), Lf = this.sweep([[-H - 0.12, 1.05], [-H - 0.1, 0]], { uv: (s, d, a, y) => [(s / L) * n, y / 1.05] });
      this.mesh(mergeGeometries([R, Lf]), wall);
      this.both([[H + 0.12, 1.05], [H + 0.5, 1.05], [H + 0.5, -1.5]], con, { uv });
      const mesh = canvas(64, 64, (x) => { x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(190,200,210,.8)'; x.lineWidth = 2.4; x.strokeRect(0, 0, 64, 64); x.beginPath(); x.moveTo(32, 0); x.lineTo(32, 64); x.moveTo(0, 32); x.lineTo(64, 32); x.stroke(); }, { repeat: true });
      this.both([[H + 0.45, 1.05], [H + 0.45, 3.2], [H + 0.1, 3.7]], new T.MeshStandardMaterial({ map: mesh, transparent: true, depthWrite: false, side: T.DoubleSide, roughness: 0.6, opacity: 0.55 }), { uv: (s, d) => [s * 2, d * 2], receive: false });
      this.instances(new T.CylinderGeometry(0.05, 0.06, 2.4, 6), new T.MeshStandardMaterial({ color: 0x8c949c, metalness: 0.7, roughness: 0.4 }), this.every(5, (s) => [-1, 1].map((d) => this.place(s, d * (H + 0.48), 2.1))));
      this.both([[H + 0.5, 0], [H + 5, -0.3], [H + 20, -6]], new T.MeshStandardMaterial({ map: this.tex.grass, normalMap: this.tex.grassN, color: 0xa9b87e, roughness: 1 }), { uv: (s, d) => [s / 7, d / 7], step: 2 });
    }
  }

  ramps() {
    const arrow = (a, b) => canvas(256, 256, (x) => { x.fillStyle = '#17191d'; x.fillRect(0, 0, 256, 256); x.strokeStyle = b; x.lineWidth = 3; for (let i = 0; i < 256; i += 16) { x.globalAlpha = 0.12; x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); } x.globalAlpha = 1; x.strokeStyle = a; x.lineWidth = 34; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(38, 90); x.lineTo(128, 190); x.lineTo(218, 90); x.stroke(); x.fillStyle = a; x.fillRect(0, 0, 9, 256); x.fillRect(247, 0, 9, 256); }, { repeat: true });
    const mats = { jump: arrow('#ff8a1a', '#ffb066'), barrel: arrow('#a04dff', '#c79bff') }, side = new T.MeshStandardMaterial({ color: 0x23272d, metalness: 0.6, roughness: 0.5, side: T.DoubleSide });
    for (const r of this.track.ramps) {
      const N = 16, top = [], uv = [], sd = [], idx = [], si = [], back = [];
      const P = (d, l, h) => { const q = this.track.point(r.s + d, l); return [q.x, q.y + h, q.z]; };
      for (let i = 0; i <= N; i++) {
        const d = (r.len * i) / N, h = Track.rampHeight(r, d) + 0.015, L = r.lat - r.w / 2, R = r.lat + r.w / 2;
        top.push(...P(d, L, h), ...P(d, R, h)); uv.push(0, d / 5, 1, d / 5); sd.push(...P(d, L, -0.1), ...P(d, L, h), ...P(d, R, -0.1), ...P(d, R, h));
        if (i < N) { const a = i * 2, b = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); si.push(b, b + 1, b + 4, b + 1, b + 5, b + 4, b + 2, b + 6, b + 3, b + 3, b + 6, b + 7); }
        if (i === N) { const b = i * 4; si.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const mk = (p, ix, u) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); if (u) g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
      const map = mats[r.type];
      this.mesh(mk(top, idx, uv), new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: this.theme.night ? 1.6 : 0.7, roughness: 0.6, metalness: 0.2 })); this.mesh(mk(sd, si), side, { cast: true });
    }
  }

  bottles() {
    const body = new T.CapsuleGeometry(0.3, 0.7, 6, 16), cap = new T.CylinderGeometry(0.13, 0.16, 0.25, 12).translate(0, 0.72, 0), n = this.track.bottles.length;
    this.bottleMesh = [new T.InstancedMesh(body, new T.MeshStandardMaterial({ color: 0x0b55e6, emissive: 0x0a5cff, emissiveIntensity: this.theme.night ? 0.8 : 0.12, metalness: 0.92, roughness: 0.16 }), n), new T.InstancedMesh(cap, new T.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 1, roughness: 0.25 }), n)];
    this.bottleAt = this.track.bottles.map((b) => this.place(b.s, b.lat, 1.0));
    for (const m of this.bottleMesh) { m.frustumCulled = false; this.scene.add(m); }
    this.tmp = new T.Object3D();
  }

  gantry() {
    const H = this.track.half, night = this.theme.night, metal = new T.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.7, roughness: 0.4 });
    const banner = (text, bg, fg) => canvas(2048, 256, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 2048, 256); x.fillStyle = fg; x.font = 'italic 800 190px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 1024, 138, 1700); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) { x.fillRect(i * 16, j * 32, 16, 32); x.fillRect(1920 + i * 16, j * 32, 16, 32); } });
    const add = (s, map) => {
      const parts = [], q = this.place(s, 0); const box = (w, h, d, x, y, z) => parts.push(new T.BoxGeometry(w, h, d).translate(x, y, z));
      for (const e of [-1, 1]) for (const z of [-0.6, 0.6]) box(0.3, 8.6, 0.3, e * (H + 1.5), 4.3, z);
      for (const y of [6.5, 8.5]) for (const z of [-0.6, 0.6]) box(2 * H + 3.3, 0.18, 0.18, 0, y, z);
      for (let i = 0; i < 16; i++) parts.push(new T.BoxGeometry(0.1, 2.4, 0.1).rotateZ(i % 2 ? 0.55 : -0.55).translate((i / 15 - 0.5) * 2 * H, 7.5, 0.6));
      const g = new T.Group(); const f = new T.Mesh(mergeGeometries(parts), metal); f.castShadow = true;
      const b = new T.Mesh(new T.PlaneGeometry(2 * H * 0.86, 2.3), new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: night ? 1.3 : 0.25, roughness: 0.6 })); b.position.set(0, 7.5, -0.75); b.rotation.y = Math.PI;
      g.add(f, b); g.position.set(q.x, q.y, q.z); g.rotation.y = q.ry; this.scene.add(g);
    };
    add(1, banner('VECTOR RUSH', '#c9121f', '#ffffff'));
    const n = banner(this.track.cfg.name.toUpperCase(), '#0d1118', night ? '#5fd4ff' : '#ffffff');
    for (const u of [0.25, 0.52, 0.72, 0.93]) { let s = u * this.track.length; if (this.track.ramps.some((r) => s > r.s - 10 && s < r.s + 130)) s += 170; add(s, n); }
  }

  // Heightfield that hugs the road and rises into hills or falls to the sea.
  terrain() {
    const t = this.track, cell = this.quality.terrain, coast = this.kind === 'coast', M = 620;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of t.p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
    x0 -= M; z0 -= M; const nx = Math.ceil((x1 + M - x0) / cell) + 1, nz = Math.ceil((z1 + M - z0) / cell) + 1;
    const pos = new Float32Array(nx * nz * 3), dist = (this.dist = new Float32Array(nx * nz)), S = []; for (let i = 0; i < t.n; i += 5) S.push(t.p[i]);
    const flat = t.half + 3 + cell * 1.5;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell, z = z0 + j * cell; let b = 1e18, y = 0;
      for (const p of S) { const d = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (d < b) { b = d; y = p[1]; } }
      const d = Math.sqrt(b), k = j * nx + i; dist[k] = d; let h = y - 2.3;
      const u = clamp((d - flat) / (coast ? 150 : 240), 0, 1);
      if (coast) { const land = y - 2.3 + fbm(x / 60, z / 60, 4) * 7 * u, hill = fbm(x / 260 + 9, z / 260, 4); h = lerp(land, hill > 0.52 ? 8 + (hill - 0.52) * 420 : -14, smoothstep(d, 110, 330)); }
      else { const r = ridge(x / 420 + 4, z / 420 + 1, 6), near = fbm(x / 45, z / 45, 4) - 0.42; h += u * near * 40 + smoothstep(d, flat, 420) * (r * 330 - 40); }
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let o = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], o); o += 6; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(new T.BufferAttribute(idx, 1)); g.computeVertexNormals();
    this.height = (x, z) => { const u = (x - x0) / cell, v = (z - z0) / cell, i = clamp(Math.floor(u), 0, nx - 2), j = clamp(Math.floor(v), 0, nz - 2), a = u - i, b = v - j, y = (p, q) => pos[(q * nx + p) * 3 + 1]; return { y: lerp(lerp(y(i, j), y(i + 1, j), a), lerp(y(i, j + 1), y(i + 1, j + 1), a), b), d: dist[j * nx + i], n: g.attributes.normal.getY(j * nx + i) }; };
    this.area = { x0, z0, w: (nx - 1) * cell, h: (nz - 1) * cell };
    const m = new T.MeshStandardMaterial({ roughness: 0.96 }), X = this.tex;
    m.onBeforeCompile = (sh) => {
      scatter(sh, this);
      Object.assign(sh.uniforms, { gT: { value: X.grass }, rT: { value: X.rock }, sT: { value: X.sand || X.rock }, coast: { value: coast ? 1 : 0 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec3 wN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=position;wN=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec3 wN;uniform sampler2D gT,rT,sT;uniform float coast;')
        .replace('#include <map_fragment>', `vec3 n0=normalize(wN);vec3 a0=pow(abs(n0),vec3(4.));a0/=a0.x+a0.y+a0.z;
        vec3 gr=mix(texture2D(gT,wP.xz*.11).rgb,texture2D(gT,wP.zx*vec2(.031,-.037)+.4).rgb,.5)*mix(vec3(1.),texture2D(gT,wP.xz*.013).rgb*3.2,.6);
        vec3 rk=texture2D(rT,wP.zy*.05).rgb*a0.x+texture2D(rT,wP.xy*.05).rgb*a0.z+texture2D(rT,wP.xz*.05).rgb*a0.y;rk*=mix(vec3(1.),(texture2D(rT,wP.zy*.009).rgb*a0.x+texture2D(rT,wP.xy*.009).rgb*(a0.z+a0.y))*3.6,.65);
        float v=texture2D(gT,wP.xz*.021).g;float rock=(1.-smoothstep(.7,.86,n0.y+(v-.35)*.22));
        vec3 c;if(coast>.5){vec3 sd=texture2D(sT,wP.xz*.09).rgb*vec3(1.5,1.4,1.22);gr*=vec3(.72,1.12,.62);c=mix(gr,sd,(1.-smoothstep(1.2,3.6,wP.y+(v-.3)*3.)));c=mix(c,rk,rock);}
        else{gr*=vec3(.62,.95,.7);rk*=vec3(.78,.86,1.);c=mix(gr,rk,rock);float sn=smoothstep(120.,185.,wP.y+(v-.35)*90.)*smoothstep(.45,.75,n0.y);c=mix(c,vec3(.85,.87,.92),sn);}
        diffuseColor.rgb*=c;`);
    };
    this.mesh(g, m);
  }

  trees() {
    const coast = this.kind === 'coast', want = this.quality.trees * (coast ? 0.45 : 1), R = rng(7), a = this.area, list = [], col = [], H = this.track.half;
    for (let i = 0; i < want * 14 && list.length < want; i++) {
      // Most trees line the road, where they matter for the sense of speed.
      let x, z; if (R() < 0.75) { const s = R() * this.track.length, d = (R() < 0.5 ? -1 : 1) * (H + 11 + R() ** 1.7 * 170), q = this.place(s, d); x = q.x; z = q.z; } else { x = a.x0 + R() * a.w; z = a.z0 + R() * a.h; }
      const h = this.height(x, z); if (h.d < H + 9 || h.n < 0.72 || h.y > 165 || (coast && h.y < 2.5) || fbm(x / 70, z / 70, 3) < 0.4) continue;
      const size = coast ? 8 + R() * 6 : 9 + R() * 11; list.push({ x, y: h.y - 0.4, z, ry: R() * 6.28, sx: size, sy: size * (0.9 + R() * 0.25), sz: size, c: new T.Color().setHSL(0.24 + R() * 0.06, 0.25, 0.55 + R() * 0.3) }); col.push(coast ? 3 : Math.floor(R() * 3));
    }
    const quads = [0, 1, 2].map((k) => new T.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 3)), g = mergeGeometries(quads); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    g.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(col), 1));
    const m = new T.MeshLambertMaterial({ map: this.tex.trees, alphaTest: 0.38, side: T.DoubleSide, color: coast ? 0xffffff : 0xffffff });
    const patch = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float cell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=vec2((cell+.01+uv.x*.98)*.25,uv.y);'); };
    m.onBeforeCompile = (sh) => { patch(sh); scatter(sh, this); sh.uniforms.treeN = { value: new T.Vector3(0, 0.75, 0).addScaledVector(this.sunDir, 0.45).normalize() }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 treeN;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize((viewMatrix*vec4(treeN,0.)).xyz);'); };
    const mesh = this.instances(g, m, list, { cast: this.quality.shadow >= 2048 });
    mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: this.tex.trees, alphaTest: 0.4, side: T.DoubleSide }); mesh.customDepthMaterial.onBeforeCompile = patch;
  }

  // Grass tufts along the verge.
  grass() {
    const n = this.quality.trees >= 6000 ? 11000 : this.quality.trees >= 3000 ? 4500 : 0; if (!n) return;
    const R = rng(33), H = this.track.half, list = [];
    const map = canvas(256, 128, (x) => { const r = rng(5); x.lineCap = 'round'; for (let i = 0; i < 90; i++) { const a = 20 + r() * 216, h = 40 + r() * 78, l = (r() - 0.5) * 46; x.strokeStyle = `hsl(${62 + r() * 30},${34 + r() * 22}%,${28 + r() * 26}%)`; x.lineWidth = 2 + r() * 3; x.beginPath(); x.moveTo(a, 130); x.quadraticCurveTo(a, 128 - h * 0.6, a + l, 128 - h); x.stroke(); } });
    for (let i = 0; i < n; i++) { const s = R() * this.track.length, e = 0.9 + R() ** 1.6 * 11, q = this.place(s, (R() < 0.5 ? -1 : 1) * (H + e)); if (fbm(q.x / 9, q.z / 9, 2) < 0.3) continue; const v = 0.6 + R() * 0.8, y = q.y + (e < 3 ? -0.1 * (e - 0.5) : -0.25 - (e - 3) * 0.383), h = this.height(q.x, q.z).y; list.push({ x: q.x, y: Math.max(y, h) - 0.04, z: q.z, ry: R() * 6.28, sx: v * 1.5, sy: v * 0.75, sz: v * 1.5, c: new T.Color().setHSL(0.16 + R() * 0.08, 0.25, 0.7 + R() * 0.25) }); }
    const g = mergeGeometries([0, 1].map((k) => new T.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 2))), a = g.attributes.normal; for (let i = 0; i < a.count; i++) a.setXYZ(i, 0, 1, 0);
    const m = new T.MeshLambertMaterial({ map, alphaTest: 0.35, side: T.DoubleSide }); m.onBeforeCompile = (sh) => { scatter(sh, this); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(vec3(.13,.14,.05),vec3(.46,.42,.17),vMapUv.y)*(.8+.4*sampledDiffuseColor.g);').replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);vec3 nonPerturbedNormal=normal;'); };
    this.instances(g, m, list, { receive: true });
  }

  rocks() {
    const R = rng(21), g = new T.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.7 + ridge(x * 1.3 + 5, y * 1.3 + z * 1.7 + 9, 4) * 0.55; p.setXYZ(i, x * k, y * k * 0.8, z * k); } g.computeVertexNormals();
    const list = []; for (let i = 0; i < 520; i++) { const s = R() * this.track.length, q = this.place(s, (R() < 0.5 ? -1 : 1) * (this.track.half + 6 + R() * R() * 50)), h = this.height(q.x, q.z); if (h.d < this.track.half + 5) continue; const e = 0.6 + R() ** 3 * 5; if (h.d < this.track.half + 4 + e) continue; list.push({ x: q.x, y: h.y + e * 0.15, z: q.z, rx: R() * 3, ry: R() * 6, s: e, c: new T.Color().setHSL(0.07, 0.1, 0.55 + R() * 0.25) }); }
    this.instances(g, new T.MeshStandardMaterial({ map: this.tex.rock, normalMap: this.tex.rockN, roughness: 0.95 }), list, { cast: this.quality.shadow >= 2048, receive: true });
  }

  coast() {
    const sea = new T.MeshStandardMaterial({ color: 0x0b4a63, roughness: 0.16, metalness: 0.1, normalMap: this.tex.sandN, normalScale: new T.Vector2(0.55, 0.55) });
    sea.onBeforeCompile = (sh) => { sh.uniforms.time = this.uniforms.time; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <normal_fragment_maps>', 'vec3 mapN=(texture2D(normalMap,vNormalMapUv+time*.012).xyz+texture2D(normalMap,vNormalMapUv.yx*1.7-time*.016).xyz)-1.;mapN.xy*=normalScale;normal=normalize(tbn*mapN);'); };
    const g = new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2); g.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 420)); const m = this.mesh(g, sea, { receive: false }); m.position.set(500, 0.1, 100); m.updateMatrix();
    // Grandstands with a printed crowd along the main straight.
    const R = rng(5), H = this.track.half, crowd = canvas(1024, 512, (x) => { x.fillStyle = '#20242b'; x.fillRect(0, 0, 1024, 512); for (let r = 0; r < 16; r++) for (let i = 0; i < 100; i++) { if (R() < 0.12) continue; const cx = i * 10.24 + 5 + R() * 3, cy = r * 32 + 22; x.fillStyle = `hsl(${R() * 360},${10 + R() * 35}%,${22 + R() * 45}%)`; x.fillRect(cx - 4, cy - 5, 8, 14); x.fillStyle = ['#e8b892', '#c68a62', '#7a4e33', '#f1cba8'][Math.floor(R() * 4)]; x.beginPath(); x.arc(cx, cy - 9, 3.4, 0, 7); x.fill(); } }, { repeat: true });
    const seat = new T.PlaneGeometry(30, 15.5).rotateX(-Math.PI / 2 + 0.5).translate(0, 5.2, 0), frame = mergeGeometries([new T.BoxGeometry(30.4, 0.4, 15).translate(0, 15.2, 0.8), ...[-15, -5, 5, 15].map((x) => new T.BoxGeometry(0.4, 15, 0.4).translate(x, 7.6, -7.2)), new T.BoxGeometry(30, 1.6, 0.5).translate(0, 0.8, 6.9), new T.BoxGeometry(30, 9.5, 0.4).translate(0, 4.7, -7)]);
    const spots = []; for (const [u, side, n] of [[0.968, -1, 5], [0.012, -1, 5], [0.02, 1, 4], [0.27, -1, 3], [0.6, 1, 3], [0.9, -1, 3]]) for (let i = 0; i < n; i++) { const s = u * this.track.length + i * 32, p = this.place(s, side * (H + 15), -0.6); p.ry += side > 0 ? Math.PI / 2 : -Math.PI / 2; spots.push(p); }
    // The seats face local +Z, so rotate each stand toward the road.
    this.instances(seat, new T.MeshStandardMaterial({ map: crowd, roughness: 0.9, side: T.DoubleSide }), spots, { receive: true });
    this.instances(frame, new T.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.5, metalness: 0.2 }), spots, { cast: false, receive: true });
    const flag = this.every(60, (s, i) => ({ ...this.place(s, (i % 2 ? 1 : -1) * (H + 3), 4.5), c: new T.Color().setHSL((i * 0.137) % 1, 0.8, 0.5) }));
    this.instances(new T.CylinderGeometry(0.05, 0.07, 9, 6), new T.MeshStandardMaterial({ color: 0xe5e8ec, metalness: 0.6, roughness: 0.4 }), flag.map(({ c, ...f }) => f));
    this.instances(new T.PlaneGeometry(1.1, 5, 1, 1).translate(0.62, 1.8, 0), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.8 }), flag);
  }

  city() {
    const t = this.track, H = t.half, R = rng(11), list = [], cars = [];
    const free = (x, z, r) => { for (let i = 0; i < t.n; i += 6) if ((t.p[i][0] - x) ** 2 + (t.p[i][2] - z) ** 2 < r * r) return false; return true; };
    const spots = []; const add = (x, z, w, d, h, ry) => { const r = Math.hypot(w, d) / 2; if (!free(x, z, r + H + 7)) return; for (const s of spots) if ((s[0] - x) ** 2 + (s[1] - z) ** 2 < (s[2] + r) ** 2 * 0.62) return; spots.push([x, z, r]); list.push({ x, y: h / 2 - 3, z, sx: w, sy: h, sz: d, ry, c: new T.Color(R(), R(), R()) }); };
    for (let i = 0; i < 1100; i++) { const s = R() * t.length, side = R() < 0.5 ? -1 : 1, w = 20 + R() * 20, d = 20 + R() * 22, q = this.place(s, side * (H + 26 + R() * 46)); add(q.x, q.z, w, d, 34 + R() ** 1.6 * 130, q.ry); }
    for (let i = 0; i < 2600; i++) { const w = 26 + R() * 34; add(-900 + R() * 2900, -1650 + R() * 3200, w, 26 + R() * 34, 50 + R() ** 2.4 * 260, R() < 0.5 ? 0 : 0.6); }
    const geo = new T.BoxGeometry(1, 1, 1), m = new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 oP,oN,oS;varying vec3 seed;').replace('#include <begin_vertex>', '#include <begin_vertex>\noS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));oP=(position+.5)*oS;oN=normal;seed=instanceColor;').replace('#include <color_vertex>', 'vColor=vec3(1.);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 oP,oN,oS;varying vec3 seed;float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}')
        .replace('#include <emissivemap_fragment>', `vec3 a1=abs(oN);bool roof=a1.y>.5;vec2 q=vec2(a1.x>.5?oP.z:oP.x,oP.y);float wd=a1.x>.5?oS.z:oS.x;
        vec2 sz=seed.x<.35?vec2(2.1,3.3):seed.x<.7?vec2(1.15,3.1):vec2(3.3,3.4);vec2 id=floor(q/sz),f=fract(q/sz);vec2 fw=fwidth(q/sz);float far=clamp(max(fw.x,fw.y)*1.6-.25,0.,1.);
        vec2 e=seed.x<.35?vec2(.14,.2):seed.x<.7?vec2(.08,.3):vec2(.03,.24);float win=smoothstep(e.x-fw.x,e.x+fw.x,f.x)*(1.-smoothstep(1.-e.x-fw.x,1.-e.x+fw.x,f.x))*smoothstep(e.y-fw.y,e.y+fw.y,f.y)*(1.-smoothstep(1.-e.y*.6-fw.y,1.-e.y*.6+fw.y,f.y));
        float rnd=h2(id+floor(seed.yz*97.)+a1.x*31.);float fl=h2(vec2(id.y,floor(seed.y*91.)));float lit=step(.68+.2*seed.z,rnd)+step(.95,fl)*.6;lit=min(lit,1.);
        vec3 wc=mix(vec3(1.,.72,.42),vec3(.72,.86,1.),step(.62,fract(rnd*7.3+seed.y)));float room=.12+.88*pow(h2(id*3.1+seed.xy),2.2);
        vec3 base=mix(vec3(.09,.1,.13),vec3(.2,.19,.19),seed.y);
        if(roof){diffuseColor.rgb=vec3(.02);}else{diffuseColor.rgb=mix(base,vec3(.012,.016,.025),win);roughnessFactor=mix(.75,.12,win);
        vec3 em=wc*lit*room*win*(.55+.45*f.y);em=mix(em,wc*.07,far*.8);totalEmissiveRadiance+=em*.95;
        float crown=(1.-smoothstep(.1,.9,abs(oS.y-1.6-oP.y)))*step(.62,seed.z);vec3 cc=.5+.5*cos(6.283*(seed.x+vec3(0.,.33,.67)));totalEmissiveRadiance+=cc*cc*crown*3.2;
        float edge=step(.86,seed.y)*(1.-smoothstep(.1,.35,min(q.x,wd-q.x)));totalEmissiveRadiance+=cc.brg*edge*1.8;
        totalEmissiveRadiance+=mix(vec3(1.,.55,.25),cc,.5)*exp(-oP.y*.06)*.2;}`);
    };
    this.instances(geo, m, list);
    // Streets far below, drawn as a lit grid.
    const street = canvas(512, 512, (x) => { x.fillStyle = '#04050a'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#1a1510'; x.fillRect(226, 0, 60, 512); x.fillRect(0, 226, 512, 60); for (let i = 0; i < 512; i += 32) { for (const [a, b] of [[226, i], [286, i], [i, 226], [i, 286]]) { const g = x.createRadialGradient(a, b, 0, a, b, 22); g.addColorStop(0, 'rgba(255,190,110,.9)'); g.addColorStop(1, 'rgba(255,150,60,0)'); x.fillStyle = g; x.fillRect(a - 22, b - 22, 44, 44); } } for (let i = 0; i < 40; i++) { x.fillStyle = i % 2 ? '#ff4030' : '#fff3d8'; x.fillRect(i % 2 ? 242 : 268, i * 13, 3, 5); } }, { repeat: true });
    street.repeat.set(40, 40); const gm = this.mesh(new T.PlaneGeometry(4800, 4800).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: street }), { receive: false }); gm.position.set(540, -3, -20); gm.updateMatrix();
    this.instances(new T.CylinderGeometry(1.5, 1.7, 1, 14).translate(0, -0.5, 0), new T.MeshStandardMaterial({ color: 0x565b62, roughness: 0.9 }), this.every(42, (s) => { const p = this.place(s, 0, -3.1); return { ...p, sy: p.y + 3 }; }));
    // Street lamps match the light pools painted by the road shader.
    const pole = mergeGeometries([new T.CylinderGeometry(0.09, 0.15, 9, 8).translate(0, 4.5, 0), new T.BoxGeometry(3.4, 0.1, 0.12).translate(-1.6, 9, 0)]), head = new T.BoxGeometry(1.3, 0.09, 0.34).translate(-2.9, 8.93, 0), lamps = [];
    for (let i = 0; i < Math.round(t.length / this.lampGap); i++) { const sd = i % 2 ? -1 : 1, p = this.place(i * this.lampGap, sd * (H + 0.5)); if (sd > 0) p.ry += Math.PI; lamps.push(p); }
    this.instances(pole, new T.MeshStandardMaterial({ color: 0x3a3f47, metalness: 0.8, roughness: 0.4 }), lamps); this.instances(head, new T.MeshBasicMaterial({ color: new T.Color(6, 4.3, 2.6) }), lamps);
    const signs = [['NOVA', '#ff2d6a'], ['KAIRO', '#22d3ff'], ['VECTOR RUSH', '#ff4a26'], ['ORBITAL', '#9b5cff'], ['HALCYON', '#36f0a0'], ['MERIDIAN', '#ffc53a']];
    signs.forEach(([w, c], i) => { const map = canvas(512, 256, (x) => { const g = x.createLinearGradient(0, 0, 512, 256); g.addColorStop(0, '#07080f'); g.addColorStop(1, c); x.fillStyle = g; x.fillRect(0, 0, 512, 256); x.fillStyle = '#fff'; x.shadowColor = c; x.shadowBlur = 24; x.font = 'italic 800 110px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(w, 256, 120, 460); x.fillStyle = c; x.fillRect(60, 200, 392, 7); }), mat = new T.MeshBasicMaterial({ map, side: T.DoubleSide, color: new T.Color(1.7, 1.7, 1.7) }), pos = [];
      for (let j = 0; j < 3; j++) { const s = ((i + j * 6 + 0.4) / 18) * t.length, sd = (i + j) % 2 ? 1 : -1, p = this.place(s, sd * (H + 8.5), 9); p.ry += Math.PI + sd * 0.35; pos.push(p); }
      this.instances(new T.PlaneGeometry(13, 6.5), mat, pos); this.instances(new T.BoxGeometry(0.6, 30, 0.6).translate(0, -18, 0.4), new T.MeshStandardMaterial({ color: 0x30343b, metalness: 0.6, roughness: 0.5 }), pos); });
  }

  // Captures the surroundings at the start line so cars reflect the actual scene.
  bake(renderer) {
    const q = this.track.at(20), rt = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType }), cam = new T.CubeCamera(0.5, 3000, rt); cam.position.set(q.x, q.y + 3.2, q.z); this.scene.add(cam);
    const pm = new T.PMREMGenerator(renderer), d = this.dome; for (const m of this.bottleMesh) m.visible = false;
    d.position.copy(cam.position); const first = new T.Scene(); this.scene.remove(d); first.add(d); const e0 = pm.fromScene(first, 0, 0.1, 1500); this.scene.add(d); this.scene.environment = e0.texture; this.scene.environmentIntensity = this.theme.env;
    renderer.shadowMap.autoUpdate = false; cam.update(renderer, this.scene); renderer.shadowMap.autoUpdate = true; const e1 = pm.fromCubemap(rt.texture); this.scene.environment = e1.texture; e0.dispose(); rt.dispose(); pm.dispose(); this.scene.remove(cam); for (const m of this.bottleMesh) m.visible = true; this.envRT = e1;
  }

  update(time, camera, car, model) {
    this.uniforms.time.value = time; this.dome.position.copy(camera.position);
    const bob = Math.sin(time * 2.6) * 0.1, o = this.tmp;
    this.track.bottles.forEach((b, i) => { const p = this.bottleAt[i]; o.position.set(p.x, p.y + bob, p.z); o.rotation.set(0.25, time * 2.4 + i, 0); o.scale.setScalar(b.taken > 0 ? 0 : 1); o.updateMatrix(); for (const m of this.bottleMesh) m.setMatrixAt(i, o.matrix); }); for (const m of this.bottleMesh) m.instanceMatrix.needsUpdate = true;
    // The shadow volume leads the car and snaps to texels to prevent shimmering.
    const sun = this.sun, h = car.heading, tx = 92 / sun.shadow.mapSize.x, r = model.root.position, c = (this._c ??= new T.Vector3()); c.set(r.x + Math.sin(h) * 24, r.y, r.z + Math.cos(h) * 24);
    const right = (this._r ??= new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), this.sunDir).normalize()), up = (this._u ??= new T.Vector3().crossVectors(this.sunDir, right)); const a = Math.round(c.dot(right) / tx) * tx - c.dot(right), b = Math.round(c.dot(up) / tx) * tx - c.dot(up); c.addScaledVector(right, a).addScaledVector(up, b);
    sun.target.position.copy(c); sun.position.copy(c).addScaledVector(this.sunDir, 120);
    if (this.lamp) {
      const i = Math.round(car.s / this.lampGap), q = this.place(i * this.lampGap, (i % 2 ? -1 : 1) * (this.track.half - 2.4), 7), z = car.s - i * this.lampGap; this.lamp.position.set(q.x, q.y, q.z); this.lamp.intensity = 120 * Math.max(0, 1 - Math.abs(z) / 19) ** 0.7;
      const f = Math.sin(h), g = Math.cos(h); this.beam.position.set(r.x + f * 2.1, r.y + 0.75, r.z + g * 2.1); this.beam.target.position.set(r.x + f * 30, r.y - 0.6 + car.pitch * 28, r.z + g * 30); this.beam.visible = car.wreck <= 0;
    }
  }

  dispose() { this.scene.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose(); if (o.isInstancedMesh) o.dispose(); }); this.sun.shadow.map?.dispose(); this.envRT?.dispose(); }
}
