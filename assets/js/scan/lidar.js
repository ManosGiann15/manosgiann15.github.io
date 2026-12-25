/* A simulated spinning multi-channel LiDAR. Every point is a ray cast from one sensor position
   against a ground plane, cones and the car, so rings and shadows come from the geometry. */
import { rng, clamp, mix, makeCloud, noise3, thin } from './sdf.js';
import { car, carTone, CAR_LO, CAR_HI } from './car.js';

export const SENSOR_H = 1.9;

/* Track centre line as a Catmull-Rom spline, then cones offset to both sides. Formula Student rules:
   blue on the driver's left, yellow on the right. The path is listed from the camera outwards and the
   car drives towards the camera, so the driver's left is the right-hand side of the picture. */
export function layCones(path, half, gap) {
  const pts = [], cat = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < path.length - 3; i++) for (let k = 0; k < 40; k++) pts.push([0, 1].map(a => cat(path[i][a], path[i + 1][a], path[i + 2][a], path[i + 3][a], k / 40)));
  const cones = [];
  for (const side of [-1, 1]) {
    let last = null;
    for (let i = 1; i < pts.length - 1; i++) {
      const tx = pts[i + 1][0] - pts[i - 1][0], tz = pts[i + 1][1] - pts[i - 1][1], l = Math.hypot(tx, tz) || 1;
      const x = pts[i][0] - (tz / l) * half * side, z = pts[i][1] + (tx / l) * half * side;
      if (!last || Math.hypot(x - last[0], z - last[1]) >= gap) { cones.push({ x, z, s: 1, blue: side > 0 }); last = [x, z]; }
    }
  }
  return cones;
}

/* traffic cone, .325 m tall at s = 1, on a square foot */
function coneSdf(x, y, z, s) {
  x /= s; y /= s; z /= s;
  const foot = Math.max(Math.abs(x) - .114, Math.abs(z) - .114, Math.abs(y - .014) - .014);
  const q = Math.sqrt(x * x + z * z) - mix(.088, .022, clamp(y / .325, 0, 1));
  return Math.min(foot, Math.max(q * .97, y - .325, -y)) * s;
}

/* opts: n, cones, carAt {x, z, yaw}, inView(x, y, z), seed */
export function scanTrack({ n, cones, carAt, inView, seed = 7, maxRange = 46, channels = 68 }) {
  const rand = rng(seed), H = SENSOR_H, out = makeCloud(n);
  const cy = Math.cos(carAt.yaw), sy = Math.sin(carAt.yaw), carC = Math.hypot(carAt.x, carAt.z);
  const toCar = (x, z) => { const dx = x - carAt.x, dz = z - carAt.z; return [dx * cy - dz * sy, dx * sy + dz * cy]; };

  /* channel elevations, packed towards the horizon like a real long-range unit */
  const elev = k => -mix(.9, 62, Math.pow(k, 1.75)) * Math.PI / 180;

  const targets = cones.map(c => ({ az: Math.atan2(c.x, -c.z), half: Math.atan2(.19 * c.s, Math.hypot(c.x, c.z)), r: Math.hypot(c.x, c.z), c }));
  const carHalf = Math.atan2(1.75, carC), carAz = Math.atan2(carAt.x, -carAt.z);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  /* Cast one ray at the car (target -1), one cone (its index) or the ground (null).
     Everything else still blocks it. Fills R with the return and says whether it hit its target. */
  const R = { t: 0, nx: 0, ny: 0, nz: 0, tone: 0, col: 0, blue: 0, dx: 0, dy: 0, dz: 0 };
  const O = toCar(0, 0);
  const cast = (az, el, target) => {
    const ce = Math.cos(el), dx = Math.sin(az) * ce, dy = Math.sin(el), dz = -Math.cos(az) * ce;
    let best = dy < -1e-3 ? H / -dy : 1e9, kind = null;
    R.dx = dx; R.dy = dy; R.dz = dz;
    if (Math.abs(wrap(az - carAz)) < carHalf) {
      const u = dx * cy - dz * sy, w = dx * sy + dz * cy;
      let t0 = 0, t1 = best;
      const slab = (o1, d1, a, b) => { const i = 1 / (Math.abs(d1) < 1e-9 ? 1e-9 : d1), p = (a - o1) * i, q = (b - o1) * i; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); };
      slab(O[0], u, CAR_LO[0], CAR_HI[0]); slab(H, dy, CAR_LO[1], CAR_HI[1]); slab(O[1], w, CAR_LO[2], CAR_HI[2]);
      for (let t = t0, i = 0; t < t1 && i < 160; i++) {
        const x = O[0] + u * t, y = H + dy * t, z = O[1] + w * t, s = car(x, y, z);
        if (s < .0025) {
          best = t; kind = -1;
          if (target === -1) {
            const e = .004, gx = car(x + e, y, z) - s, gy = car(x, y + e, z) - s, gz = car(x, y, z + e) - s, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
            R.nx = (gx * cy + gz * sy) / l; R.ny = gy / l; R.nz = (-gx * sy + gz * cy) / l; R.tone = carTone(x, y, z) / 1.25; R.col = 0; R.blue = 0;
          }
          break;
        }
        t += Math.max(s * .9, .0025);
      }
    }
    for (let q = 0; q < targets.length; q++) {
      const tg = targets[q]; if (Math.abs(wrap(az - tg.az)) > tg.half) continue;
      const c = tg.c, r = tg.r;
      for (let t = Math.max(0, r - .4), i = 0; t < Math.min(best, r * 1.12 + .8) && i < 70; i++) {
        const x = dx * t - c.x, y = H + dy * t, z = dz * t - c.z, s = coneSdf(x, y, z, c.s);
        if (s < .002) {
          best = t; kind = q;
          if (target === q) {
            const h = y / (.325 * c.s), stripe = h > .42 && h < .66, l = Math.sqrt(x * x + z * z) || 1;
            if (h < .1) { R.nx = 0; R.ny = 1; R.nz = 0; } else { R.nx = x / l * .98; R.ny = .2; R.nz = z / l * .98; }
            R.col = stripe ? 0 : 1; R.tone = stripe && !c.blue ? .16 : 1; R.blue = c.blue ? 1 : 0;   // white band on blue, black band on yellow
          }
          break;
        }
        t += Math.max(s * .92, .002);
      }
    }
    if (kind === null && target === null) {
      if (best > maxRange || rand() < clamp((best - 16) / 60, 0, .5)) return false;
      const x = dx * best, z = dz * best;
      if (!inView(x, 0, z)) return false;
      R.tone = (.34 + .3 * noise3(x * 1.3, 0, z * 1.3)) * mix(1, .5, clamp(best / 34, 0, 1));
    }
    R.t = best;
    return kind === target;
  };

  /* cone trace: true when nothing on the car comes within the block's angular radius */
  const missesCar = (az, el, rad) => {
    const ce = Math.cos(el), dx = Math.sin(az) * ce, dy = Math.sin(el), dz = -Math.cos(az) * ce, u = dx * cy - dz * sy, w = dx * sy + dz * cy;
    for (let t = carC - 1.9; t < carC + 1.9;) { const s = car(O[0] + u * t, H + dy * t, O[1] + w * t); if (s < t * rad) return false; t += Math.max(s * .9 - t * rad * .5, .01); }
    return true;
  };

  /* Objects get a finer, jittered raster (a foveated scan). The returns are then thinned to an
     even spacing so they stipple cleanly instead of beating against the pixel grid. */
  let used = 0;
  const flush = (hits, quota) => {
    const c = hits.length / 9, P = new Float32Array(c * 3);
    for (let i = 0; i < c; i++) { P[i * 3] = hits[i * 9]; P[i * 3 + 1] = hits[i * 9 + 1]; P[i * 3 + 2] = hits[i * 9 + 2]; }
    const m = Math.min(quota, c), { order } = thin(P, c, m, .09);
    for (let k = 0; k < m; k++, used++) {
      const q = order[k] * 9;
      out.pos.set([hits[q], hits[q + 1], hits[q + 2]], used * 3);
      out.nor.set([hits[q + 3] * 127, hits[q + 4] * 127, hits[q + 5] * 127, 127], used * 4);
      out.dat.set([hits[q + 6] * 255, hits[q + 7] * 255, hits[q + 8] * 255, (k / m) * 255], used * 4);
    }
  };
  const keep = hits => hits.push(R.dx * R.t, H + R.dy * R.t, R.dz * R.t, R.nx, R.ny, R.nz, R.tone, R.col, R.blue);
  const fine = Math.sqrt(60000 / n);

  { /* car, tested in blocks first so empty sky costs nothing */
    const hits = [], a = .0074 * fine / carC, av = a * 1.1, B = 5, elLo = -Math.atan2(H, carC - 1.9), elHi = -Math.atan2(H - 1.3, carC + 1.7);
    for (let az0 = carAz - carHalf; az0 <= carAz + carHalf; az0 += a * B) for (let el0 = elLo; el0 <= elHi; el0 += av * B) {
      if (missesCar(az0 + a * B / 2, el0 + av * B / 2, a * B * .8)) continue;
      for (let i = 0; i < B; i++) for (let j = 0; j < B; j++) if (cast(az0 + (i + rand()) * a, el0 + (j + rand()) * av, -1)) keep(hits);
    }
    flush(hits, Math.floor(n * .4));
  }
  for (let q = 0; q < targets.length; q++) {
    const { c, r, az, half } = targets[q]; if (!inView(c.x, .15, c.z)) continue;
    const hits = [], a = clamp(.004 + r * .00075, .006, .03) * fine / r, elLo = -Math.atan2(H, r - .17), elHi = -Math.atan2(H - .34 * c.s, r + .05);
    for (let u = az - half; u <= az + half; u += a) for (let v = elLo; v <= elHi; v += a) if (cast(u + rand() * a, v + rand() * a, q)) keep(hits);
    flush(hits, Math.floor(n * .016));
  }

  /* ground rings: pick the azimuth step that spends the rest of the budget */
  const need = n - used, ring = k => elev((k + .5) / channels), spin = (i, s) => (i / s) * 6.283185 - Math.PI;
  let c0 = 0; for (let k = 0; k < channels; k += 2) for (let i = 0; i < 300; i++) if (cast(spin(i, 300), ring(k), null)) c0++;
  const steps = Math.floor(300 * need / Math.max(1, c0 * 2) * .985);
  for (let k = 0; k < channels; k++) for (let i = 0; i < steps && used < n; i++) if (cast(spin(i, steps), ring(k), null)) {
    const r = R.t + (rand() - .5) * .006;
    out.pos.set([R.dx * r, H + R.dy * r, R.dz * r], used * 3); out.dat[used * 4] = R.tone * 255; used++;
  }
  for (let i = used; i < n; i++) { const q = Math.floor(rand() * used); out.pos.copyWithin(i * 3, q * 3, q * 3 + 3); out.dat[i * 4 + 3] = 255; } // spare points stay hidden
  return out;
}
