/* Signed distance primitives and surface sampling. No allocations in the hot paths. */

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
export function smax(a, b, k) { return -smin(-a, -b, k); }

export function box(x, y, z, hx, hy, hz, r = 0) {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
export function capsule(x, y, z, ax, ay, az, bx, by, bz, r) { return cone2(x, y, z, ax, ay, az, bx, by, bz, r, r); }
/* capsule whose radius runs from r1 at a to r2 at b */
export function cone2(x, y, z, ax, ay, az, bx, by, bz, r1, r2) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  const qx = px - dx * h, qy = py - dy * h, qz = pz - dz * h;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (r1 + (r2 - r1) * h);
}
export function ellipsoid(x, y, z, a, b, c) {
  const px = x / a, py = y / b, pz = z / c, k0 = Math.sqrt(px * px + py * py + pz * pz);
  if (k0 < 1e-5) return -Math.min(a, b, c);
  const qx = px / a, qy = py / b, qz = pz / c;
  return (k0 * (k0 - 1)) / Math.sqrt(qx * qx + qy * qy + qz * qz);
}
export function sphere(x, y, z, r) { return Math.sqrt(x * x + y * y + z * z) - r; }
/* cylinder along x */
export function cylX(x, y, z, r, h, e = 0) {
  const a = Math.sqrt(y * y + z * z) - r + e, b = Math.abs(x) - h + e;
  const oa = Math.max(a, 0), ob = Math.max(b, 0);
  return Math.min(Math.max(a, b), 0) + Math.sqrt(oa * oa + ob * ob) - e;
}

/* cheap value noise, enough for ground texture and trabecular bone */
function hash3(i, j, k) { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 - 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(i, j, k), hash3(i + 1, j, k), u), l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
    l(l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v), w);
}

/* A scene is N points: position, normal (w = 1 when it should shade as a surface) and
   data = [tone, amber, teal, stipple rank], all bytes. */
export function makeCloud(n) {
  return { n, pos: new Float32Array(n * 3), nor: new Int8Array(n * 4), dat: new Uint8Array(n * 4) };
}

/* Dart throwing with a shrinking radius: picks n of the c points in P so that they are evenly
   spaced, in progressive order (any prefix is evenly spaced too). */
export function thin(P, c, n, r) {
  const order = new Int32Array(n), used = new Uint8Array(c), H = 1 << 17;
  let got = 0;
  for (let pass = 0; pass < 15 && got < n && got < c; pass++, r *= .8) {
    const head = new Int32Array(H).fill(-1), next = new Int32Array(c), inv = 1 / r, r2 = r * r;
    const key = (i, j, k) => ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 0) & (H - 1);
    const put = q => { const h = key(Math.floor(P[q * 3] * inv), Math.floor(P[q * 3 + 1] * inv), Math.floor(P[q * 3 + 2] * inv)); next[q] = head[h]; head[h] = q; };
    for (let i = 0; i < got; i++) put(order[i]);
    for (let q = 0; q < c && got < n; q++) {
      if (used[q]) continue;
      const x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2], ci = Math.floor(x * inv), cj = Math.floor(y * inv), ck = Math.floor(z * inv);
      let ok = true;
      for (let i = -1; i < 2 && ok; i++) for (let j = -1; j < 2 && ok; j++) for (let k = -1; k < 2 && ok; k++)
        for (let o = head[key(ci + i, cj + j, ck + k)]; o >= 0; o = next[o]) {
          const dx = P[o * 3] - x, dy = P[o * 3 + 1] - y, dz = P[o * 3 + 2] - z;
          if (dx * dx + dy * dy + dz * dz < r2) { ok = false; break; }
        }
      if (ok) { used[q] = 1; order[got++] = q; put(q); }
    }
  }
  for (let q = 0; q < c && got < n; q++) if (!used[q]) order[got++] = q;
  return { order, got };
}

/* Even, blue-noise-like sampling of an SDF surface. Points come out in progressive order,
   so the first k of them are themselves evenly spread. That order becomes the stipple rank. */
export function sampleSurface(sdf, lo, hi, n, seed, eps) {
  const rand = rng(seed), ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const s = Math.max(...ext) / 72, dims = ext.map(e => Math.ceil(e / s)), cells = [];
  for (let i = 0; i < dims[0]; i++) for (let j = 0; j < dims[1]; j++) for (let k = 0; k < dims[2]; k++)
    if (Math.abs(sdf(lo[0] + (i + .5) * s, lo[1] + (j + .5) * s, lo[2] + (k + .5) * s)) < s * .95) cells.push(i, j, k);
  const nc = cells.length / 3, m = Math.round(n * 2.6), P = new Float32Array(m * 3), G = new Float32Array(m * 3);
  let c = 0, guard = m * 6;
  while (c < m && guard-- > 0) {
    const q = Math.floor(rand() * nc) * 3;
    let x = lo[0] + (cells[q] + rand()) * s, y = lo[1] + (cells[q + 1] + rand()) * s, z = lo[2] + (cells[q + 2] + rand()) * s, d = sdf(x, y, z), gx = 0, gy = 0, gz = 0;
    if (Math.abs(d) > s * .6) continue;                       // thin shell, so density follows area
    for (let it = 0; it < 4; it++) {
      gx = sdf(x + eps, y, z) - sdf(x - eps, y, z); gy = sdf(x, y + eps, z) - sdf(x, y - eps, z); gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
      const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l;
      const step = d / clamp(l / (2 * eps), .5, 1.5);
      x -= gx * step; y -= gy * step; z -= gz * step; d = sdf(x, y, z);
      if (Math.abs(d) < eps * .2) break;
    }
    if (Math.abs(d) > eps) continue;
    P[c * 3] = x; P[c * 3 + 1] = y; P[c * 3 + 2] = z; G[c * 3] = gx; G[c * 3 + 1] = gy; G[c * 3 + 2] = gz; c++;
  }
  const { order, got } = thin(P, c, n, Math.sqrt((nc * s * s * .9) / n) * 4);
  const out = makeCloud(n);
  for (let i = 0; i < n; i++) {
    const q = order[i % got];
    for (let a = 0; a < 3; a++) { out.pos[i * 3 + a] = P[q * 3 + a]; out.nor[i * 4 + a] = Math.round(G[q * 3 + a] * 127); }
    out.nor[i * 4 + 3] = 127;
    out.dat[i * 4] = 255; out.dat[i * 4 + 3] = Math.floor((i / n) * 255);
  }
  return out;
}

/* Reorder a cloud so that index i sits in roughly the same part of the picture in every scene:
   sort into columns by view x, then each column by view y. Neighbours stay neighbours, so the
   morph flows instead of exploding. m is a column-major view matrix. */
export function orderByView(cloud, m) {
  const n = cloud.n, u = new Float32Array(n), v = new Float32Array(n), id = new Uint32Array(n), p = cloud.pos;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], w = Math.max(.5, -(m[2] * x + m[6] * y + m[10] * z + m[14]));
    u[i] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w; v[i] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w; id[i] = i;
  }
  id.sort((a, b) => u[a] - u[b]);
  const k = Math.ceil(Math.sqrt(n));
  for (let c = 0; c < n; c += k) id.subarray(c, Math.min(n, c + k)).sort((a, b) => v[a] - v[b]);
  const o = makeCloud(n);
  for (let i = 0; i < n; i++) {
    const s = id[i];
    o.pos.set(p.subarray(s * 3, s * 3 + 3), i * 3); o.nor.set(cloud.nor.subarray(s * 4, s * 4 + 4), i * 4); o.dat.set(cloud.dat.subarray(s * 4, s * 4 + 4), i * 4);
  }
  return o;
}
