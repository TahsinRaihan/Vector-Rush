// Car visuals: detailed model parts, layered paint, live reflections, lights, exhaust flames, and suspension motion.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carParts } from './assets.js';
import { damp } from './physics.js';

const { clamp, smoothstep } = T.MathUtils;
const loaded = new Map();

// Detail levels: 0 for the garage and player, 1 for rivals, 2 for shadows only.
export function loadCar(id, lod) {
  const k = `${id}_${lod}`;
  if (!loaded.has(k)) loaded.set(k, carParts(`cars/${k}.glb`).then((p) => { loaded.set(k, p); return p; }, (e) => { loaded.delete(k); throw e; }));
  return loaded.get(k);
}
const ready = (id, lod) => { const p = loaded.get(`${id}_${lod}`); return p && !p.then ? p : null; };

// Surroundings captured around the player car, shared by every reflective material that opts in.
export const live = { map: { value: null }, on: { value: 0 } };

// Applies the baked per-vertex tint, occlusion, metalness, and roughness, plus optional paint flakes and live reflections.
function surface(m, { flakes = 0, reflect = false } = {}) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { liveMap: live.map, liveOn: live.on });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint;attribute vec2 mr;varying vec4 vT;varying vec2 vM;varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=tint;vM=mr;vO=position;');
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vT;varying vec2 vM;varying vec3 vO;uniform samplerCube liveMap;uniform float liveOn;
      vec3 h3(vec3 p){p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx)-.5;}`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb*=vT.rgb;')
      .replace('#include <roughnessmap_fragment>', flakes ? 'float roughnessFactor=roughness;' : 'float roughnessFactor=max(.06,roughness*vM.y);')
      .replace('#include <metalnessmap_fragment>', flakes ? 'float metalnessFactor=metalness;' : 'float metalnessFactor=metalness*vM.x;')
      .replace('#include <aomap_fragment>', `float ao=vT.a;float nv=clamp(dot(geometryNormal,geometryViewDir),0.,1.);float so=clamp(pow(nv+ao,exp2(-16.*material.roughness-1.))-1.+ao,0.,1.);so=mix(so,1.,.12);
      reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=so;reflectedLight.directDiffuse*=mix(1.,ao,.4);
      #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect*=so;
      #endif`);
    if (flakes) f = f.replace('#include <normal_fragment_maps>', `float fd=length(vViewPosition);float fk=${flakes.toFixed(2)}*(1.-smoothstep(3.,9.,fd));if(fk>.01)normal=normalize(normal+h3(floor(vO*2600.))*fk);`);
    if (reflect) f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if(liveOn>.0){vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);radiance=mix(radiance,textureLod(liveMap,rw,1.+material.roughness*5.).rgb,liveOn);
      #ifdef USE_CLEARCOAT
      vec3 rc=inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix);clearcoatRadiance=mix(clearcoatRadiance,textureLod(liveMap,rc,0.).rgb*.85,liveOn);
      #endif
      }`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `car${flakes}${reflect}`;
  return m;
}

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

export class CarModel {
  // Loads what the constructor needs. Rivals share geometry, so repeated cars cost nothing extra.
  static load(spec, lod = 0) { return Promise.all([loadCar(spec.id, lod), loadCar(spec.id, 2)]); }

  constructor(spec, { color = spec.paint, lod = 0, lights = false, reflect = false } = {}) {
    sprites();
    this.spec = spec;
    const root = (this.root = new T.Group()), tilt = (this.tilt = new T.Group()), body = (this.body = new T.Group()), P = ready(spec.id, lod), S = ready(spec.id, 2), meta = P.meta, hero = lod === 0;
    root.add(tilt); tilt.add(body);
    const add = (geo, mat, parent = body) => { if (!geo) return null; const m = new T.Mesh(geo, mat); m.castShadow = false; parent.add(m); return m; };
    this.paint = surface(hero ? new T.MeshPhysicalMaterial({ color, metalness: spec.metal ?? 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.02 }) : new T.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.18 }), { flakes: hero ? 0.055 : 0.001, reflect });
    const solid = surface(new T.MeshStandardMaterial({ roughness: 1, metalness: 1, side: T.DoubleSide }), { reflect });
    this.tail = new T.MeshStandardMaterial({ color: 0x3a0202, emissive: 0xff0a06, emissiveIntensity: 1.5, roughness: 0.2 });
    this.head = new T.MeshStandardMaterial({ color: 0x9aa0a8, emissive: 0xeaf4ff, emissiveIntensity: lights ? 5 : 0.9, roughness: 0.15, metalness: 0.4 });
    add(P.body_paint, this.paint); add(P.body_solid, solid); add(P.body_tail, this.tail); add(P.body_head, this.head);
    const glass = add(P.body_glass, surface(new T.MeshStandardMaterial({ color: 0x07090c, metalness: 0, roughness: 0.04, transparent: true, opacity: hero ? 0.72 : 0.9 }), { reflect })); if (glass) glass.renderOrder = 2;

    // Low-detail stand-in casts the shadow so the detailed mesh is drawn only once.
    const proxy = add(S.body_shadow, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); proxy.castShadow = true; proxy.renderOrder = -1;

    // Wheels: one instanced pair per axle.
    this.mount = meta.hubs.map(([x, y, z, r]) => ({ x, y, z, r }));
    this.wheels = ['wheelF_solid', 'wheelR_solid'].map((k) => { const w = new T.InstancedMesh(P[k], solid, 2); w.frustumCulled = false; w.castShadow = false; tilt.add(w); return w; });
    this.radius = meta.hubs[2][3];
    const L = meta.len, W = meta.width;
    this.shade = new T.Mesh(new T.PlaneGeometry(W * 1.32, L * 1.17), new T.MeshBasicMaterial({ map: blob, color: 0x000000, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.shade.rotation.x = -Math.PI / 2; this.shade.position.y = 0.025; root.add(this.shade);

    const glow = (color, size, x, y, z, parent = body) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: flare, color, blending: T.AdditiveBlending, transparent: true, depthWrite: false }));
      s.position.set(x, y, z); s.scale.setScalar(size); parent.add(s); return s;
    };
    // Lamp glows fade out when seen from the wrong side.
    const facing = (s, dir) => { const a = new T.Vector3(), b = new T.Vector3(); s.level = 1; s.onBeforeRender = (r, sc, cam) => { s.parent.getWorldDirection(a); b.setFromMatrixPosition(cam.matrixWorld).sub(s.getWorldPosition(this._v)).normalize(); s.material.opacity = s.level * smoothstep(a.dot(b) * dir, 0.05, 0.7); }; return s; };
    const zf = L / 2 - 0.12, zr = -L / 2 + (spec.exhaust?.[2] ?? 0), [ex, ey] = spec.exhaust ?? [0.3, 0.33], [hx, hy, hz] = meta.head ?? spec.head ?? [W / 2 - 0.28, 0.62, zf], [tx, ty, tz] = meta.tail ?? [spec.lamp?.[0] ?? 0.6, spec.lamp?.[1] ?? 0.7, -L / 2];
    this.brakeGlow = [-1, 1].map((s) => facing(glow(0xff1408, 0.85, s * tx, ty, tz - 0.12), -1));
    this.headGlow = lights && !spec.open ? [-1, 1].map((s) => facing(glow(0xcfe4ff, 1.5, s * hx, hy, hz + 0.1), 1)) : [];
    this.flames = [-1, 1].map((s) => {
      const g = new T.ConeGeometry(0.075, 1, 14, 8, true); g.translate(0, 0.5, 0); g.rotateX(-Math.PI / 2);
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { c: { value: new T.Color() }, t: { value: 0 } },
        vertexShader: 'varying float h;varying vec3 n,v;uniform float t;void main(){h=-position.z;vec3 p=position;p.xy*=1.+.5*h*(1.-h)+.05*sin(h*14.-t*70.);vec4 q=modelViewMatrix*vec4(p,1.);n=normalMatrix*normal;v=-q.xyz;gl_Position=projectionMatrix*q;}',
        fragmentShader: 'varying float h;varying vec3 n,v;uniform vec3 c;void main(){float g=clamp(1.-h,0.,1.);float f=pow(clamp(abs(dot(normalize(n),normalize(v))),.001,1.),1.6);float d=.88+.12*sin(h*26.-2.);gl_FragColor=vec4(mix(c,vec3(1.),g*g*g*.85)*g*sqrt(g)*f*d*7.,1.);}' });
      const f = new T.Mesh(g, m); f.position.set(s * ex, ey, zr); f.visible = false; body.add(f); return f;
    });
    this.flameGlow = glow(0x4aa8ff, 3, 0, ey + 0.1, zr - 0.2); this.flameGlow.visible = false;
    this.spinAngle = 0; this.sus = { y: 0, vy: 0, p: 0, vp: 0, r: 0, vr: 0 };
    this._m = new T.Matrix4(); this._q = new T.Quaternion(); this._e = new T.Euler(0, 0, 0, 'YXZ'); this._one = new T.Vector3(1, 1, 1); this._v = new T.Vector3();
    this.pose({ steer: 0 });
  }

  setPaint(hex) { this.paint.color.setHex(hex); }

  // Writes wheel transforms for steering, spin, camber, and suspension travel.
  pose({ steer, travel = 0 }) {
    for (let i = 0; i < 4; i++) {
      const m = this.mount[i], right = i % 2 === 1, front = i < 2, load = this.sus.p * (front ? 1 : -1) * 0.35 + this.sus.r * (right ? -1 : 1) * 0.5;
      this._v.set(m.x, m.y + clamp(travel * 0.5 + load, -0.03, 0.045), m.z);
      this._e.set(right ? -this.spinAngle : this.spinAngle, (front ? -steer : 0) + (right ? Math.PI : 0), 0);
      this._m.compose(this._v, this._q.setFromEuler(this._e), this._one);
      this.wheels[front ? 0 : 1].setMatrixAt(i % 2, this._m);
    }
    for (const w of this.wheels) w.instanceMatrix.needsUpdate = true;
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
    this.spinAngle += (c.u / this.radius) * dt * (c.braking && c.u > 5 ? 0.6 : 1);
    this.pose({ steer: clamp(c.delta * 1.25, -0.6, 0.6), travel: c.grounded ? 0 : -0.05 });
    const brake = c.braking;
    this.tail.emissiveIntensity = damp(this.tail.emissiveIntensity, brake ? 12 : 2.2, 25, dt);
    for (const s of this.brakeGlow) s.level = brake ? 0.9 : 0.2;
    const b = c.boost, on = b > 0 || (c.shift > 0.05 && c.u > 30);
    const col = b === 3 ? 0xb44dff : b === 2 ? 0xff5a1f : b === 1 ? 0x3f9dff : 0xff8a30;
    for (const f of this.flames) {
      f.visible = on;
      if (on) { f.material.uniforms.c.value.setHex(col); f.material.uniforms.t.value = time; const l = (b === 3 ? 1.9 : b === 2 ? 1.45 : b ? 1.05 : 0.3) * (0.85 + Math.random() * 0.3); f.scale.set(1.15, 0.95, l); }
    }
    this.flameGlow.visible = b > 0; this.flameGlow.material.color.setHex(col); { const w = (this.spec.open ? 1.2 : 2.2) + Math.random() * 0.5; this.flameGlow.scale.set(w, w * 0.3, 1); }
    this.shade.visible = c.grounded && !wreck;
    tilt.visible = !(c.ghost > 0 && Math.sin(time * 34) > 0.35);
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
  }
}
