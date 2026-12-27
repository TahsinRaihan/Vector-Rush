// Circuit geometry: a resampled spline with banking, ramps, and an optimized racing line.
// This module has no rendering dependencies so it can run in tests.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
export const RAMP = { jump: { len: 24, h: 3.1, w: 8 }, barrel: { len: 26, h: 3.5, w: 6 } };

export class Track {
  constructor(cfg) {
    this.cfg = cfg;
    this.width = cfg.width;
    this.half = cfg.width / 2;
    this.build(cfg.pts);
    this.ramps = cfg.ramps.map(([u, lat, type]) => ({ s: u * this.length, lat, type, ...RAMP[type] }));
    this.bottles = [];
    const count = Math.round(this.length / 210);
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.6) / count) * this.length;
      if (this.ramps.some((r) => s > r.s - 45 && s < r.s + 110)) continue;
      const side = (i % 3) - 1;
      for (let j = 0; j < 3; j++)
        this.bottles.push({ s: s + j * 9, lat: side * this.half * 0.5, taken: 0 });
    }
    this.racingLine();
  }

  build(pts) {
    const n = pts.length, dense = [];
    for (let i = 0; i < n; i++) {
      const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((k) => pts[(i + k + n) % n]);
      const d = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
      for (let k = 0; k < 120; k++) {
        const t = lerp(t1, t2, k / 120);
        dense.push([0, 1, 2].map((c) => {
          const m = (a, b, ta, tb) => (a * (tb - t) + b * (t - ta)) / (tb - ta);
          const a1 = m(p0[c], p1[c], 0, t1), a2 = m(p1[c], p2[c], t1, t2), a3 = m(p2[c], p3[c], t2, t3);
          const b1 = m(a1, a2, 0, t2), b2 = m(a2, a3, t1, t3);
          return m(b1, b2, t1, t2);
        }));
      }
    }
    let line = this.resample(dense);
    for (let k = 0; k < 260; k++)
      line = line.map((p, i) => {
        const a = line[(i || line.length) - 1], b = line[(i + 1) % line.length];
        return [0, 1, 2].map((c) => p[c] * 0.5 + (a[c] + b[c]) * 0.25);
      });
    line = this.resample(line);
    const N = (this.n = line.length);
    this.p = line;
    this.ds = this.length / N;
    const f = (this.f = []), r = (this.r = []), heading = [];
    for (let i = 0; i < N; i++) {
      const a = line[(i + N - 1) % N], b = line[(i + 1) % N];
      const h = Math.hypot(b[0] - a[0], b[2] - a[2]);
      f.push([(b[0] - a[0]) / h, (b[1] - a[1]) / h, (b[2] - a[2]) / h]);
      r.push([-f[i][2], f[i][0]]);
      heading.push(Math.atan2(f[i][0], f[i][2]));
    }
    const raw = heading.map((h, i) => {
      const d = heading[(i + 3) % N] - heading[(i + N - 3) % N];
      return -Math.atan2(Math.sin(d), Math.cos(d)) / (6 * this.ds);
    });
    const smooth = (a, w) => a.map((_, i) => {
      let t = 0;
      for (let k = -w; k <= w; k++) t += a[(i + k + N) % N];
      return t / (2 * w + 1);
    });
    this.k = smooth(raw, 4); // Signed curvature, positive for right turns.
    this.bank = smooth(this.k.map((k) => clamp(k * 17, -0.15, 0.15)), 14);
  }

  resample(pts) {
    const acc = [0], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      acc.push(acc[i] + Math.hypot(b[0] - a[0], b[2] - a[2]));
    }
    this.length = acc[n];
    const N = Math.round(acc[n] / 2), out = [];
    for (let i = 0, j = 0; i < N; i++) {
      const s = (i / N) * acc[n];
      while (acc[j + 1] < s) j++;
      const t = (s - acc[j]) / (acc[j + 1] - acc[j]);
      out.push([0, 1, 2].map((c) => lerp(pts[j][c], pts[(j + 1) % n][c], t)));
    }
    return out;
  }

  wrap(s) {
    s %= this.length;
    return s < 0 ? s + this.length : s;
  }

  // Shortest signed distance from b to a along the circuit.
  gap(a, b) {
    const d = this.wrap(a - b);
    return d > this.length / 2 ? d - this.length : d;
  }

  at(s, out = {}) {
    const q = this.wrap(s) / this.ds, i = Math.floor(q) % this.n, j = (i + 1) % this.n, t = q - Math.floor(q);
    const p = this.p, f = this.f;
    out.x = lerp(p[i][0], p[j][0], t);
    out.y = lerp(p[i][1], p[j][1], t);
    out.z = lerp(p[i][2], p[j][2], t);
    out.fx = lerp(f[i][0], f[j][0], t);
    out.fz = lerp(f[i][2], f[j][2], t);
    out.slope = lerp(f[i][1], f[j][1], t);
    out.k = lerp(this.k[i], this.k[j], t);
    out.bank = lerp(this.bank[i], this.bank[j], t);
    out.heading = Math.atan2(out.fx, out.fz);
    return out;
  }

  // World position of a point given by distance along the circuit and offset to the right.
  point(s, lat, out = {}) {
    const a = this.at(s, out);
    a.y -= a.bank * lat;
    a.x -= a.fz * lat;
    a.z += a.fx * lat;
    return a;
  }

  project(x, z, hint = -1) {
    const N = this.n, p = this.p;
    let best = 1e18, bi = 0;
    if (hint >= 0) {
      const c = Math.round(hint / this.ds);
      for (let k = -10; k <= 10; k++) {
        const i = (c + k + N) % N, d = (p[i][0] - x) ** 2 + (p[i][2] - z) ** 2;
        if (d < best) (best = d), (bi = i);
      }
    } else
      for (let i = 0; i < N; i++) {
        const d = (p[i][0] - x) ** 2 + (p[i][2] - z) ** 2;
        if (d < best) (best = d), (bi = i);
      }
    const f = this.f[bi], r = this.r[bi], dx = x - p[bi][0], dz = z - p[bi][2];
    return { s: this.wrap(bi * this.ds + dx * f[0] + dz * f[2]), lat: dx * r[0] + dz * r[1] };
  }

  rampAt(s, lat, margin = 0) {
    for (const r of this.ramps) {
      const d = this.gap(s, r.s);
      if (d >= 0 && d <= r.len && Math.abs(lat - r.lat) < r.w / 2 + margin) return r;
    }
    return null;
  }

  static rampHeight(r, d) {
    const t = clamp(d / r.len, 0, 1);
    return r.h * t * t * (1.5 - 0.5 * t);
  }

  // Minimum-curvature racing line and the matching target speed profile.
  racingLine() {
    const step = 4, M = Math.floor(this.n / step), lim = this.half - 3;
    const lat = new Float64Array(M);
    const pos = (i) => {
      const k = ((i + M) % M) * step, l = lat[(i + M) % M];
      return [this.p[k][0] + this.r[k][0] * l, this.p[k][2] + this.r[k][1] * l];
    };
    for (let it = 0; it < 500; it++)
      for (let i = 0; i < M; i++) {
        const a = pos(i - 1), b = pos(i + 1), c = pos(i), k = i * step;
        const a2 = pos(i - 2), b2 = pos(i + 2);
        const mx = (4 * (a[0] + b[0]) - a2[0] - b2[0]) / 6 - c[0], mz = (4 * (a[1] + b[1]) - a2[1] - b2[1]) / 6 - c[1];
        lat[i] = clamp(lat[i] + 0.7 * (mx * this.r[k][0] + mz * this.r[k][1]), -lim, lim);
      }
    this.lineLat = lat;
    this.lineStep = this.length / M;
    const K = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      const a = pos(i - 2), c = pos(i), b = pos(i + 2);
      const h1 = Math.atan2(c[0] - a[0], c[1] - a[1]), h2 = Math.atan2(b[0] - c[0], b[1] - c[1]);
      const d = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1));
      K[i] = -d / Math.hypot((b[0] - a[0]) / 2, (b[1] - a[1]) / 2);
    }
    this.lineK = K;
  }

  line(s) {
    const q = this.wrap(s) / this.lineStep, M = this.lineLat.length, i = Math.floor(q) % M, t = q - Math.floor(q);
    return lerp(this.lineLat[i], this.lineLat[(i + 1) % M], t);
  }

  // Highest speed at distance s that still allows braking for every corner ahead.
  safeSpeed(s, u, latAcc, brake) {
    let v = 999;
    const M = this.lineK.length, i0 = Math.floor(this.wrap(s) / this.lineStep);
    const reach = Math.min(M, Math.ceil(((u * u) / (2 * brake) + 30) / this.lineStep));
    for (let k = 0; k < reach; k++) {
      const c = Math.abs(this.lineK[(i0 + k) % M]) + 1e-5;
      const vc2 = Math.min(latAcc / c, 14000);
      v = Math.min(v, Math.sqrt(vc2 + 2 * brake * k * this.lineStep));
    }
    return v;
  }
}
