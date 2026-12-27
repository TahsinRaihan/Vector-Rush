// Builds the drivable car visuals from the shared base model: reshaped body, aero kit, materials, and animation.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carParts, texture } from './assets.js';
import { damp } from './physics.js';

const { clamp, smoothstep } = T.MathUtils;
const RADIUS = 0.375;
const WHEELS = [[0.975, 1.485], [-0.975, 1.485], [0.975, -1.31], [-0.975, -1.31]];
let kit;

export async function loadCars() {
  const [lod0, lod1, lod2, ao, tire, tireN] = await Promise.all([
    carParts('car/lod0.glb'), carParts('car/lod1.glb'), carParts('car/lod2.glb'),
    texture('car/ao.webp'), texture('car/tire.webp', { srgb: true }), texture('car/tire_n.webp'),
  ]);
  for (const t of [ao, tire, tireN]) t.flipY = false;
  kit = { lod0, lod1, lod2, ao, tire, tireN };
}

function reshape(geo, b) {
  const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3();
  const f = (x, y, z, o) => {
    let Z = z, Y = y;
    if (z < -1.7) Z = -1.7 + (z + 1.7) * (1 + (b.tail - 1) * 5.5);
    if (y > 0.66) Y = 0.66 + (y - 0.66) * b.roof;
    Y += b.nose * smoothstep(z, 1.75, 2.45) * clamp((y - 0.15) * 2, 0, 1);
    const hip = 1 + (b.wide - 1) * (0.7 + 0.6 * smoothstep(-z, 0.2, 1.4));
    return o.set(x * hip, Y, Z * b.len);
  };
  const a = new T.Vector3(), c = new T.Vector3(), e = 0.004;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Normals follow the inverse-transpose of the (nearly diagonal) deformation.
    f(x + e, y, z, a); f(x - e, y, z, c); const sx = (a.x - c.x) / (2 * e);
    f(x, y + e, z, a); f(x, y - e, z, c); const sy = (a.y - c.y) / (2 * e);
    f(x, y, z + e, a); f(x, y, z - e, c); const sz = (a.z - c.z) / (2 * e);
    v.set(n.getX(i) / (sx || 1), n.getY(i) / (sy || 1), n.getZ(i) / (sz || 1)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    f(x, y, z, a);
    p.setXYZ(i, a.x, a.y, a.z);
  }
  g.computeBoundingSphere();
  return g;
}

function plate(points, depth, bevel = 0.008) {
  const s = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Airfoil section swept across the car, optionally drooping toward the tips.
function foil(span, chord, thick, sweep = 0, droop = 0) {
  const sec = [], N = 14, M = 24;
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = u * Math.PI * 2, x = (1 - Math.cos(a)) / 2;
    const t = thick * 2.4 * (Math.sqrt(x) * 0.6 - 0.25 * x - 0.35 * x * x) * (a < Math.PI ? 1 : -1);
    sec.push([x * chord, t + 0.16 * chord * x * x]);
  }
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= M; j++) {
    const s = (j / M) * 2 - 1;
    for (const [c, h] of sec) { pos.push((s * span) / 2, h - droop * s * s * s * s, -c - sweep * s * s); uv.push(j / M, c); }
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const strip = (g) => {
  const q = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
  return q;
};
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1)));

function aeroKit(spec) {
  const k = spec.kit, b = spec.body, W = b.wide, carbon = [], paint = [];
  const tail = (-1.7 - 0.24 * (1 + (b.tail - 1) * 5.5)) * b.len;
  if (k.splitter) {
    const pts = [[-0.98 * W, -0.42], [-0.9 * W, 0.0], [-0.5, 0.12], [0.5, 0.12], [0.9 * W, 0.0], [0.98 * W, -0.42]];
    carbon.push(at(plate(pts, 0.018), 0, 0.105, 2.36 * b.len, Math.PI / 2));
  }
  if (k.canard) for (const s of [-1, 1]) for (const [y, z] of [[0.34, 2.02], [0.47, 1.98]]) {
    const pts = s > 0 ? [[0, 0], [0.14, -0.05], [0.1, -0.34], [0, -0.36]] : [[0, 0], [-0.14, -0.05], [-0.1, -0.34], [0, -0.36]];
    carbon.push(at(plate(pts, 0.008, 0.003), s * 0.93 * W, y, z * b.len, Math.PI / 2 - 0.22));
  }
  for (const s of [-1, 1]) carbon.push(at(new T.BoxGeometry(0.05, 0.05, 1.75), s * 1.0 * W, 0.135, 0.07));
  const wing = [];
  if (k.wing === 'gt') {
    wing.push(foil(1.92 * W, 0.34, 0.03, 0.0, 0.05), at(foil(1.88 * W, 0.12, 0.018), 0, 0.055, -0.33, 0.45));
    for (const s of [-1, 1]) {
      wing.push(at(plate([[0.05, -0.16], [0.05, 0.12], [-0.42, 0.16], [-0.48, -0.1]], 0.012, 0.003), s * 0.97 * W, 0, 0, 0, -Math.PI / 2));
      carbon.push(at(plate([[-0.06, 0], [0.12, 0], [0.02, 0.44], [-0.16, 0.44]], 0.016, 0.003), s * 0.5, 0.82, tail + 0.17, 0, -Math.PI / 2));
    }
  } else if (k.wing === 'mid') {
    wing.push(foil(1.66 * W, 0.28, 0.028, 0.1, 0.12));
    for (const s of [-1, 1]) carbon.push(at(plate([[-0.07, 0], [0.09, 0], [0.05, 0.2], [-0.09, 0.2]], 0.022, 0.004), s * 0.48, 0.85, tail + 0.14, 0, -Math.PI / 2));
  } else if (k.wing === 'tail') {
    wing.push(foil(1.5 * W, 0.4, 0.035, 0.12, 0.05));
  } else {
    wing.push(foil(1.44 * W, 0.2, 0.024, 0.1, 0.06));
    for (const s of [-1, 1]) carbon.push(at(plate([[-0.05, 0], [0.06, 0], [0.05, 0.08], [-0.07, 0.08]], 0.018, 0.003), s * 0.42, 0.88, tail + 0.12, 0, -Math.PI / 2));
  }
  if (k.fin) carbon.push(at(plate([[0.1, 0], [0.55, 0.0], [1.72, -0.18], [1.78, 0.14], [1.35, 0.17]], 0.012, 0.004), 0, 1.1 * b.roof - 0.02, 0.05, 0, Math.PI / 2));
  if (k.scoop) {
    const s = new T.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    s.scale(0.36, 0.26, 1);
    paint.push(at(s, 0, 1.08 * b.roof, -0.2, 0.05));
  }
  const y = { gt: 1.27, mid: 1.06, tail: 0.93, low: 0.965 }[k.wing];
  return { carbon: mergeGeometries(carbon.map(strip)), paint: paint.length ? mergeGeometries(paint.map(strip)) : null, wing: mergeGeometries(wing.map(strip)), wingY: y, wingZ: tail + (k.wing === 'tail' ? 0.33 : 0.16) };
}

// Rear details projected onto the bodywork: light bar, grille, exhaust tips, and diffuser fins.
const rearCache = new Map();
function rearKit(spec, geo) {
  if (rearCache.has(spec.id)) return rearCache.get(spec.id);
  const ray = new T.Raycaster(), body = new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.DoubleSide })), from = new T.Vector3(), dir = new T.Vector3(0, 0, 1);
  const depth = (x, y) => { ray.set(from.set(x, y, -4), dir); const h = ray.intersectObject(body)[0]; return h ? h.point.z : null; };
  const ribbon = (y0, y1, half, off, taper = 0) => {
    const N = 40, pos = [], uv = [], idx = []; let last = null;
    for (let i = 0; i <= N; i++) { const t = (i / N) * 2 - 1, x = t * half, k = taper * Math.abs(t) ** 3; const a = depth(x, y0 + k), b = depth(x, y1 - k); const z = [a ?? b ?? last, b ?? a ?? last]; last = z[0]; pos.push(x, y0 + k, z[0] - off, x, y1 - k, z[1] - off); uv.push(i / N, 0, i / N, 1); if (i < N) { const v = i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const W = spec.body.wide, end = depth(0, 0.6) ?? -1.9, dark = [ribbon(0.46, 0.6, 0.74 * W, 0.012, 0.05)], metal = [];
  for (const s of [-1, 1]) for (const d of [0, 0.15]) metal.push(at(new T.CylinderGeometry(0.058, 0.052, 0.2, 20, 1, true), s * (0.24 + d), 0.33, end + 0.02, Math.PI / 2));
  for (let i = -3; i <= 3; i++) dark.push(at(new T.BoxGeometry(0.012, 0.13, 0.4), i * 0.2, 0.17, end + 0.2));
  const kit = { light: ribbon(0.655, 0.685, 0.8 * W, 0.014), dark: mergeGeometries(dark.map(strip)), metal: mergeGeometries(metal.map(strip)), end };
  rearCache.set(spec.id, kit); return kit;
}

const paintMaterial = (color, ao, rich) => rich
  ? new T.MeshPhysicalMaterial({ color, metalness: 0.62, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.025, aoMap: ao, aoMapIntensity: 1 })
  : new T.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.2, aoMap: ao });

const colored = (geo, hex) => {
  const c = new T.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  const g = strip(geo.clone());
  g.setAttribute('color', new T.BufferAttribute(g.attributes.position.count === n ? a : new Float32Array(g.attributes.position.count * 3).map((_, i) => c.toArray()[i % 3]), 3));
  return g;
};

let flare, blob;
function sprites() {
  if (flare) return;
  const make = (stops) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`));
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  };
  flare = make([[0, 1], [0.08, 0.7], [0.25, 0.18], [0.6, 0.03], [1, 0]]);
  blob = make([[0, 1], [0.55, 0.85], [0.8, 0.3], [1, 0]]);
}

const geoCache = new Map();
const shaped = (spec, lod, key) => {
  const id = spec.id + lod + key;
  if (!geoCache.has(id)) geoCache.set(id, reshape(kit[lod][key], spec.body));
  return geoCache.get(id);
};

export class CarModel {
  constructor(spec, { color = spec.paint, hero = false, lights = false } = {}) {
    sprites();
    this.spec = spec;
    const root = (this.root = new T.Group()), tilt = (this.tilt = new T.Group()), body = (this.body = new T.Group());
    root.add(tilt); tilt.add(body);
    const ao = kit.ao, lod = hero ? 'lod0' : 'lod1';
    const add = (geo, mat, parent = body) => { const m = new T.Mesh(geo, mat); m.castShadow = false; parent.add(m); return m; };
    this.paint = paintMaterial(color, ao, true);
    const carbonMat = new T.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.38, metalness: 0.4 });
    const glass = new T.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0, roughness: 0.02, transparent: true, opacity: hero ? 0.62 : 0.86, clearcoat: hero ? 1 : 0 });
    this.tail = new T.MeshStandardMaterial({ color: 0x200000, emissive: 0xff0a06, emissiveIntensity: 1.5 });
    this.head = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xeaf4ff, emissiveIntensity: lights ? 9 : 4 });
    const aero = aeroKit(spec), G = (k) => shaped(spec, lod, 'body_' + k);

    add(G('paint1'), this.paint);
    if (hero) {
      const paint2 = paintMaterial(spec.paint2, ao, true); paint2.metalness = 0.5; paint2.roughness = 0.3;
      add(G('paint2'), paint2);
      add(G('trim'), new T.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.55, metalness: 0.35, aoMap: ao }));
      add(G('accent'), new T.MeshStandardMaterial({ color: spec.accent, roughness: 0.55, aoMap: ao }));
      add(G('mirror'), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 1 }));
      add(aero.carbon, carbonMat);
    } else {
      const dark = mergeGeometries([colored(G('paint2'), spec.paint2), colored(G('trim'), 0x0c0d0f), colored(G('accent'), spec.accent), colored(aero.carbon, 0x0b0c0e)]);
      add(dark, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.4, aoMap: null }));
    }
    if (aero.paint) add(aero.paint, this.paint);
    const rear = rearKit(spec, G('paint1'));
    add(mergeGeometries([strip(G('tail')), strip(rear.light)]), this.tail);
    add(mergeGeometries([colored(rear.dark, 0x07080a), colored(rear.metal, 0x8a8f96)]), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75, side: T.DoubleSide }));
    add(mergeGeometries([strip(G('head')), strip(G('signal'))]), this.head);
    const gl = add(G('glass'), glass); gl.renderOrder = 2;

    this.wing = new T.Group(); this.wing.position.set(0, aero.wingY, aero.wingZ); this.wingY = aero.wingY; body.add(this.wing);
    add(aero.wing, spec.kit.wing === 'gt' ? carbonMat : this.paint, this.wing);

    // Low-detail stand-in casts the shadow so the detailed mesh is drawn only once.
    const proxy = add(mergeGeometries(['paint1', 'paint2', 'glass', 'trim'].map((k) => strip(shaped(spec, 'lod2', 'body_' + k)))), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    proxy.castShadow = true; proxy.renderOrder = -1;

    // Wheels: one instanced batch per material, four instances each.
    const wm = (o) => new T.MeshStandardMaterial(o), W = (k) => kit[lod]['wheel_' + k];
    const sets = hero
      ? [[W('rim1'), wm({ color: spec.rim, metalness: 0.85, roughness: 0.28 })], [W('rim2'), wm({ color: 0xaab0b8, metalness: 1, roughness: 0.16 })], [W('disc'), wm({ color: 0x8b8d90, metalness: 1, roughness: 0.42 })],
        [W('tireside'), wm({ map: kit.tire, normalMap: kit.tireN, roughness: 0.82 })], [W('tiretread'), wm({ color: 0x0b0b0c, roughness: 0.92 })]]
      : [[mergeGeometries([colored(W('rim1'), spec.rim), colored(W('rim2'), 0x9aa0a8), colored(W('disc'), 0x55585c), colored(W('tireside'), 0x0b0b0c), colored(W('tiretread'), 0x08080a)]), wm({ vertexColors: true, metalness: 0.5, roughness: 0.42 })]];
    this.wheels = sets.map(([g, m]) => { const im = new T.InstancedMesh(g, m, 4); im.frustumCulled = false; im.castShadow = false; tilt.add(im); return im; });
    if (hero) { this.pads = new T.InstancedMesh(kit.lod0.pad_pad, wm({ color: spec.caliper, metalness: 0.3, roughness: 0.35 }), 4); this.pads.frustumCulled = false; tilt.add(this.pads); }
    this.mount = WHEELS.map(([x, z]) => new T.Vector3(x * (1 + (spec.body.wide - 1)) - Math.sign(x) * 0.095, RADIUS, z * spec.body.len));

    this.shade = new T.Mesh(new T.PlaneGeometry(2.75, 5.5), new T.MeshBasicMaterial({ map: blob, color: 0x000000, alphaMap: null, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.shade.rotation.x = -Math.PI / 2; this.shade.position.y = 0.025; root.add(this.shade);

    const glow = (color, size, x, y, z, parent = body) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: flare, color, blending: T.AdditiveBlending, transparent: true, depthWrite: false }));
      s.position.set(x, y, z); s.scale.setScalar(size); parent.add(s); return s;
    };
    // Lamp glows fade out when seen from the wrong side.
    const facing = (s, dir) => { const a = new T.Vector3(), b = new T.Vector3(); s.level = 1; s.onBeforeRender = (r, sc, cam) => { s.parent.getWorldDirection(a); b.setFromMatrixPosition(cam.matrixWorld).sub(s.getWorldPosition(this._v)).normalize(); s.material.opacity = s.level * smoothstep(a.dot(b) * dir, 0.05, 0.7); }; return s; };
    const zf = 2.34 * spec.body.len, zr = rear.end;
    this.brakeGlow = [-1, 1].map((s) => facing(glow(0xff1408, 0.9, s * 0.62, 0.7, zr - 0.08), -1));
    this.headGlow = lights ? [-1, 1].map((s) => facing(glow(0xcfe4ff, 1.7, s * 0.72, 0.6, zf), 1)) : [];
    this.flames = [-1, 1].map((s) => {
      const g = new T.ConeGeometry(0.075, 1, 14, 8, true); g.translate(0, 0.5, 0); g.rotateX(-Math.PI / 2);
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { c: { value: new T.Color() }, t: { value: 0 } },
        vertexShader: 'varying float h;varying vec3 n,v;uniform float t;void main(){h=-position.z;vec3 p=position;p.xy*=1.+.25*sin(h*22.-t*60.)*h;vec4 q=modelViewMatrix*vec4(p,1.);n=normalMatrix*normal;v=-q.xyz;gl_Position=projectionMatrix*q;}',
        fragmentShader: 'varying float h;varying vec3 n,v;uniform vec3 c;void main(){float g=clamp(1.-h,0.,1.);float f=pow(clamp(abs(dot(normalize(n),normalize(v))),.001,1.),1.6);float d=.6+.4*sin(h*30.);gl_FragColor=vec4(mix(c,vec3(1.),g*g*g*.8)*g*sqrt(g)*f*d*9.,1.);}' });
      const f = new T.Mesh(g, m); f.position.set(s * 0.315, 0.33, zr - 0.06); f.visible = false; body.add(f); return f;
    });
    this.flameGlow = glow(0x4aa8ff, 3, 0, 0.42, zr - 0.25); this.flameGlow.visible = false;
    this.spinAngle = 0; this.sus = { y: 0, vy: 0, p: 0, vp: 0, r: 0, vr: 0 };
    this._m = new T.Matrix4(); this._q = new T.Quaternion(); this._e = new T.Euler(0, 0, 0, 'YXZ'); this._one = new T.Vector3(1, 1, 1); this._v = new T.Vector3();
    this.pose({ steer: 0 });
  }

  setPaint(hex) { this.paint.color.setHex(hex); }

  // Writes wheel transforms for steering, spin, and suspension travel.
  pose({ steer, travel = 0 }) {
    for (let i = 0; i < 4; i++) {
      const m = this.mount[i], right = i % 2 === 1;
      const y = m.y + clamp(travel * 0.5 + (this.sus.p * (i < 2 ? 1 : -1)) * 0.35, -0.03, 0.05);
      this._v.set(m.x, y, m.z);
      this._e.set(right ? -this.spinAngle : this.spinAngle, (i < 2 ? -steer : 0) + (right ? Math.PI : 0), 0);
      this._m.compose(this._v, this._q.setFromEuler(this._e), this._one);
      for (const w of this.wheels) w.setMatrixAt(i, this._m);
      if (this.pads) { this._e.set(0, this._e.y, 0); this._m.compose(this._v, this._q.setFromEuler(this._e), this._one); this.pads.setMatrixAt(i, this._m); }
    }
    for (const w of this.wheels) w.instanceMatrix.needsUpdate = true;
    if (this.pads) this.pads.instanceMatrix.needsUpdate = true;
  }

  // c: Vehicle state. a: interpolation factor between the last two physics steps.
  update(c, dt, a, time) {
    const { root, tilt, body, sus } = this, L = T.MathUtils.lerp;
    const x = c.px === undefined ? c.x : L(c.px, c.x, a), z = c.pz === undefined ? c.z : L(c.pz, c.z, a), y = c.py === undefined ? c.y : L(c.py, c.y, a);
    const h = c.ph === undefined ? c.heading : c.ph + Math.atan2(Math.sin(c.heading - c.ph), Math.cos(c.heading - c.ph)) * a;
    root.position.set(x, y, z);
    root.rotation.set(0, h, 0);
    const wreck = c.wreck > 0 && c.tumble;
    if (wreck) {
      tilt.rotation.set(c.tumble.rx, c.tumble.ry, c.tumble.rz);
      tilt.position.y = Math.abs(Math.sin(c.tumble.rz)) * 0.8 + (1 - Math.cos(c.tumble.rz)) * 0.45;
    } else {
      tilt.rotation.order = 'YXZ';
      tilt.rotation.set(-c.pitch, -c.spin, c.bankAngle * 1 + c.roll);
      tilt.position.y = c.roll ? (1 - Math.cos(c.roll)) * 0.6 : 0;
    }
    // Sprung body: pitch and roll react to acceleration through a damped spring.
    const g = c.grounded && !wreck ? 1 : 0;
    if (c.land) { sus.vy -= c.land * 1.5; sus.vp += c.land * 0.4; c.land = 0; }
    const rough = g * Math.min(1, c.u / 60) * 0.12 * (Math.sin(c.s * 1.7 + c.index) + Math.sin(c.s * 3.1));
    const spring = (k, target, w, z) => { const v = 'v' + k; for (let i = 0; i < 2; i++) { sus[v] += (w * w * (target - sus[k]) - 2 * z * w * sus[v]) * dt * 0.5; sus[k] += sus[v] * dt * 0.5; } };
    dt = Math.min(dt, 0.04);
    spring('p', clamp(-c.ax * 0.0021, -0.03, 0.05) * g, 13, 0.42);
    spring('r', clamp(c.ay * 0.0017, -0.062, 0.062) * g, 11, 0.45);
    spring('y', g ? -Math.min(0.02, c.u * c.u * 0.0000028) + rough * 0.012 : 0.045, 16, 0.4);
    sus.y = clamp(sus.y, -0.065, 0.07);
    body.position.y = sus.y; body.rotation.x = sus.p; body.rotation.z = sus.r;
    this.spinAngle += (c.u / RADIUS) * dt * (c.braking && c.u > 5 ? 0.6 : 1);
    this.pose({ steer: clamp(c.delta * 1.25, -0.6, 0.6), travel: c.grounded ? 0 : -0.05 });
    // Active rear wing lifts with speed and acts as an air brake.
    const brake = c.braking, up = brake ? 0.62 : clamp((c.u - 30) / 60, 0, 1) * 0.12;
    this.wing.rotation.x = damp(this.wing.rotation.x, -up, 9, dt);
    this.wing.position.y = damp(this.wing.position.y, this.wingY + (brake ? 0.07 : 0), 9, dt);
    this.tail.emissiveIntensity = damp(this.tail.emissiveIntensity, brake ? 12 : 2.2, 25, dt);
    for (const s of this.brakeGlow) s.level = brake ? 0.9 : 0.2;
    const b = c.boost, on = b > 0 || (c.shift > 0.05 && c.u > 30);
    const col = b === 3 ? 0xb44dff : b === 2 ? 0xff5a1f : b === 1 ? 0x3f9dff : 0xff8a30;
    for (const f of this.flames) {
      f.visible = on;
      if (on) { f.material.uniforms.c.value.setHex(col); f.material.uniforms.t.value = time; const l = (b === 3 ? 1.5 : b === 2 ? 1.15 : b ? 0.9 : 0.3) * (0.85 + Math.random() * 0.3); f.scale.set(1.5, 1.1, l); }
    }
    this.flameGlow.visible = b > 0; this.flameGlow.material.color.setHex(col); { const w = 2.4 + Math.random() * 0.7; this.flameGlow.scale.set(w, w * 0.3, 1); }
    this.shade.visible = c.grounded && !wreck;
    tilt.visible = !(c.ghost > 0 && Math.sin(time * 34) > 0.35);
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
  }
}
