// Particles (smoke, sparks, debris, dust) and tire marks.
import * as T from 'three';

const MAX = 900;
export class Effects {
  constructor(scene, theme) {
    this.scene = scene; this.head = 0; this.night = theme.night;
    this.p = Array.from({ length: MAX }, () => ({ life: 0 }));
    const g = (this.geo = new T.BufferGeometry()), A = (n, s) => { const a = new T.BufferAttribute(new Float32Array(MAX * s), s).setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.pos = A('position', 3); this.col = A('tint', 4); this.dat = A('data', 3);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { px: { value: 600 } },
      vertexShader: 'attribute vec4 tint;attribute vec3 data;varying vec4 c;varying vec3 d;uniform float px;void main(){c=tint;d=data;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;if(d.y<.5){vec4 q=projectionMatrix*vec4(p.xyz*(1.-min(.6*d.x/-p.z,.6)),1.);gl_Position.z=q.z/q.w*gl_Position.w;}gl_PointSize=min(data.x*px/-p.z,data.y>.5?px*.022:px*.7);if(-p.z<1.2)gl_PointSize=0.;}',
      fragmentShader: `varying vec4 c;varying vec3 d;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.54);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.;if(d.y>.5){float a=1.-smoothstep(0.,1.,r);gl_FragColor=vec4(c.rgb*a*a,0.);return;}
        float t=n(q*3.5+d.z)*.6+n(q*8.+d.z*2.)*.4;float a=(1.-smoothstep(.15,1.,r+(t-.5)*.7))*(1.-smoothstep(.55,1.,r))*c.a;gl_FragColor=vec4(c.rgb*(.75+.5*t)*a,a);}`,
    });
    this.points = new T.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 5; scene.add(this.points);
    // Tire marks: a ring buffer of quads.
    const N = (this.skN = 1400), sg = (this.sg = new T.BufferGeometry()); this.sp = new T.BufferAttribute(new Float32Array(N * 12), 3); this.sa = new T.BufferAttribute(new Float32Array(N * 4), 1); const idx = []; for (let i = 0; i < N; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    sg.setAttribute('position', this.sp); sg.setAttribute('a', this.sa); sg.setIndex(idx); this.skHead = 0;
    this.marks = new T.Mesh(sg, new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: T.DoubleSide, vertexShader: 'attribute float a;varying float v;void main(){v=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v;void main(){gl_FragColor=vec4(.004,.004,.005,v*.6);}' }));
    this.marks.frustumCulled = false; this.marks.renderOrder = 1; scene.add(this.marks); this.trails = new Map();
  }

  spawn(o) { Object.assign(this.p[this.head], { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, size: 1, grow: 0, add: 0, r: 1, gr: 1, b: 1, a: 1, seed: Math.random() * 50 }, o, { max: o.life }); this.head = (this.head + 1) % MAX; }

  smoke(x, y, z, vx, vz, k) { const s = (this.night ? 0.2 : 0.62) * (0.9 + Math.random() * 0.2), j = () => Math.random() - 0.5; this.spawn({ x: x + j() * 0.3, y: y + 0.15, z: z + j() * 0.3, vx: vx * 0.25 + j() * 2, vy: 0.8 + Math.random() * 1.2, vz: vz * 0.25 + j() * 2, drag: 1.6, size: 0.9, grow: 4.2, life: 0.9 + Math.random() * 0.6, r: s, gr: s, b: s * 1.03, a: 0.34 * k }); }

  sparks(x, y, z, vx, vz, n, power = 1) { for (let i = 0; i < n; i++) { const j = () => (Math.random() - 0.5) * 9 * power; this.spawn({ x, y, z, vx: vx * 0.75 + j(), vy: Math.random() * 5 * power, vz: vz * 0.75 + j(), g: 14, size: 0.09 + Math.random() * 0.09, add: 1, life: 0.25 + Math.random() * 0.5, r: 9, gr: 4.2, b: 1.1 }); } }

  burst(x, y, z, vx, vz, hue) { this.sparks(x, y + 0.5, z, vx, vz, 60, 1.5); for (let i = 0; i < 12; i++) { const a = i * 0.5236, d = 0.6 + Math.random() * 1.6; this.smoke(x + Math.cos(a) * d, y + Math.random() * 1.2, z + Math.sin(a) * d, vx * (1.2 + Math.random() * 1.8), vz * (1.2 + Math.random() * 1.8), 0.32); } }

  mark(key, x, y, z, nx, nz, w, alpha) {
    const last = this.trails.get(key), now = { x, y, z, nx, nz, alpha }; if (last) { const d = Math.hypot(x - last.x, z - last.z); if (d < 0.35) return; if (d < 6) { const i = this.skHead * 4, h = w / 2, q = (k, p, s) => this.sp.setXYZ(i + k, p.x + p.nx * h * s, p.y + 0.02, p.z + p.nz * h * s); q(0, last, -1); q(1, last, 1); q(2, now, -1); q(3, now, 1); for (let k = 0; k < 4; k++) this.sa.setX(i + k, k < 2 ? last.alpha : alpha); this.skHead = (this.skHead + 1) % this.skN; this.dirty = true; } } this.trails.set(key, now);
  }

  car(c, model, dt, near) {
    const s = Math.sin(c.heading), k = Math.cos(c.heading), vx = c.u * s - c.v * k, vz = c.u * k + c.v * s, slide = c.grounded && c.wreck <= 0 ? Math.max(c.drift ? 0.55 + Math.min(0.7, Math.abs(c.slip) * 1.1) : 0, Math.min(1, Math.abs(c.slip) * 4 - 0.35), c.braking && c.u > 22 ? 0.35 : 0, c.throttle && c.u < 11 && c.u > 1 ? 0.7 : 0) : 0;
    for (const e of [-1, 1]) {
      const back = model.mount[2].z, w = model.mount[2].x, x = c.x + s * back - k * w * e, z = c.z + k * back + s * w * e;
      if (slide > 0.15) { this.mark(c.index * 2 + (e > 0 ? 1 : 0), x, c.y - c.bankAngle * 0.85 * e, z, -k, s, 0.27, slide); if (near && Math.random() < dt * 80 * slide) this.smoke(x, c.y, z, vx, vz, slide); } else this.trails.delete(c.index * 2 + (e > 0 ? 1 : 0));
    }
    if (near && c.scrape > 0.3 && c.u > 8) { const e = c.scrapeSide || 1; this.sparks(c.x - k * 1.05 * e + s * (Math.random() * 3 - 1.5), c.y + 0.4 + Math.random() * 0.3, c.z + s * 1.05 * e + k * (Math.random() * 3 - 1.5), vx, vz, 3); }
    if (near && c.boost && Math.random() < dt * 45) { const col = c.boost === 3 ? [3, 1, 6] : c.boost === 2 ? [6, 2, 0.5] : [0.6, 2, 6]; this.spawn({ x: c.x - s * 2.6, y: c.y + 0.4, z: c.z - k * 2.6, vx: vx * 0.93 + (Math.random() - 0.5) * 2, vy: Math.random() * 1.5, vz: vz * 0.93 + (Math.random() - 0.5) * 2, size: 0.07, add: 1, life: 0.35, r: col[0], gr: col[1], b: col[2] }); }
    if (c.wreck > 0 && Math.random() < dt * 40) this.smoke(c.x, c.y + 0.6, c.z, vx * 0.5, vz * 0.5, 1.2);
  }

  update(dt, height) {
    this.points.material.uniforms.px.value = height * 0.9; let n = 0;
    for (const p of this.p) {
      if (p.life <= 0) continue; p.life -= dt; const f = Math.max(0, p.life / p.max), d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      this.pos.setXYZ(n, p.x, p.y, p.z); const a = p.add ? f : f * f * Math.min(1, (1 - f) * 8); this.col.setXYZW(n, p.r * (p.add ? a : 1), p.gr * (p.add ? a : 1), p.b * (p.add ? a : 1), p.a * a); this.dat.setXYZ(n, p.size, p.add, p.seed); n++;
    }
    this.geo.setDrawRange(0, n); this.pos.needsUpdate = this.col.needsUpdate = this.dat.needsUpdate = true;
    if (this.dirty) { this.sp.needsUpdate = this.sa.needsUpdate = true; this.dirty = false; }
  }
}
