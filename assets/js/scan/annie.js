/* Two illustrative scenes for the neutrino work.
   water: a neutrino strikes a nucleon inside the oxygen of a water molecule and a muon leaves.
   tank:  the muon outruns light in the water, so photons it sheds pile up into a Cherenkov cone.
          Each photon is flown from the track to the wall, the ring is simply where they land. */
import { rng, mix, clamp, smooth, makeCloud, sampleSurface, sphere } from './sdf.js';

/* ---------- water ---------- */
const BOND = .93, HALF = 52.25 * Math.PI / 180, LEAN = -.42;
const H1 = [Math.cos(LEAN + HALF) * BOND, Math.sin(LEAN + HALF) * BOND, .12], H2 = [Math.cos(LEAN - HALF) * BOND, Math.sin(LEAN - HALF) * BOND, .12];
const molecule = (x, y, z) => Math.min(sphere(x, y, z, 1), sphere(x - H1[0], y - H1[1], z - H1[2], .68), sphere(x - H2[0], y - H2[1], z - H2[2], .68));

function nucleons() { // 16 spheres packed by pulling them to the centre and pushing them apart
  const r = rng(5), p = Array.from({ length: 16 }, () => [r() - .5, r() - .5, r() - .5]);
  for (let k = 0; k < 300; k++) for (let i = 0; i < 16; i++) {
    for (let a = 0; a < 3; a++) p[i][a] *= .985;
    for (let j = 0; j < 16; j++) if (i !== j) { const d = p[i].map((v, a) => v - p[j][a]), l = Math.hypot(...d) || 1e-3; if (l < .27) for (let a = 0; a < 3; a++) p[i][a] += d[a] / l * (.27 - l) * .5; }
  }
  return p;
}
const NUC = nucleons(), STRUCK = NUC.reduce((b, p, i) => (-p[0] * .8 + p[1] * .35 + p[2] * .9 > -NUC[b][0] * .8 + NUC[b][1] * .35 + NUC[b][2] * .9 ? i : b), 0);
export const HIT = NUC[STRUCK];

export function waterCloud(n) {
  const out = makeCloud(n), rand = rng(21); let u = 0;
  const add = (c, i, f, s, ry, rx, dat) => {
    let [x, y, z] = c.pos.subarray(i * 3, i * 3 + 3), [a, b, d] = c.nor.subarray(i * 4, i * 4 + 3);
    const spin = (x, y, z) => { const c1 = Math.cos(ry), s1 = Math.sin(ry), X = x * c1 + z * s1, Z = -x * s1 + z * c1, c2 = Math.cos(rx), s2 = Math.sin(rx); return [X * c2 - y * s2, X * s2 + y * c2, Z]; };
    [x, y, z] = spin(x, y, z); [a, b, d] = spin(a, b, d);
    out.pos.set([x * s + f[0], y * s + f[1], z * s + f[2]], u * 3); out.nor.set([a, b, d, 127], u * 4); out.dat.set(dat, u * 4); u++;
  };
  const shell = Math.floor(n * .6), core = Math.floor(n * .2);
  const A = sampleSurface(molecule, [-1.05, -1.75, -1.05], [1.7, 1.25, 1.05], shell, 3, .004);
  for (let i = 0; i < shell; i++) { const o = Math.hypot(A.pos[i * 3], A.pos[i * 3 + 1], A.pos[i * 3 + 2]) < 1.01; add(A, i, [0, 0, 0], 1, 0, 0, [o ? 200 : 255, 0, 255, A.dat[i * 4 + 3]]); }
  const N = sampleSurface((x, y, z) => { let d = 9; for (const p of NUC) d = Math.min(d, sphere(x - p[0], y - p[1], z - p[2], .145)); return d; }, [-.62, -.62, -.62], [.62, .62, .62], core, 4, .002);
  for (let i = 0; i < core; i++) { const s = Math.hypot(N.pos[i * 3] - HIT[0], N.pos[i * 3 + 1] - HIT[1], N.pos[i * 3 + 2] - HIT[2]) < .15; add(N, i, [0, 0, 0], 1, 0, 0, [255, 255, s ? 128 : 0, N.dat[i * 4 + 3]]); }
  /* neighbours, so it reads as water and not one lone molecule */
  const small = Math.floor((n - u) / 11), M = sampleSurface(molecule, [-1.05, -1.75, -1.05], [1.7, 1.25, 1.05], small, 8, .006);
  const spots = [[-1.55, 1.75, -1.6], [-.35, 2.0, -2.4], [1.35, 1.85, -1.2], [2.65, 1.25, -2.2], [2.55, .1, -1.1], [2.75, -1.35, -2.0], [1.75, -2.05, -1.0], [-.75, -2.25, -2.2], [-1.45, -1.75, -1.2], [-1.75, -.35, -2.6], [3.3, -.45, -3]];
  for (const f of spots) { const s = .17 + rand() * .09, ry = rand() * 6, rx = rand() * 6; for (let i = 0; i < small; i++) add(M, i, f, s, ry, rx, [120, 0, 0, M.dat[i * 4 + 3]]); }
  while (u < n) add(M, 0, spots[0], .1, 0, 0, [0, 0, 0, 255]);
  return out;
}

/* ---------- tank ---------- */
export const TANK = { r: 1.5, h: 1.95, vertex: [-.12, .1, -.42], dir: norm([.46, -.05, -.88]), track: .46, tmax: 2.35 };
const COS = 1 / 1.33, SIN = Math.sqrt(1 - COS * COS);
function norm(v) { const l = Math.hypot(...v); return v.map(a => a / l); }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* fx points: origin 3, direction 3, [start time, range, size, colour] */
const track = (o, a, b, count, t0, t1, size, dash) => { for (let i = 0; i < count; i++) { const f = i / (count - 1); if (dash && (f * dash) % 1 > .5) continue; o.push(mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f), 0, 0, 0, mix(t0, t1, f), 99, size, 0); } };

export function waterFx() {
  const o = [], from = [-1.75, .95, 1.25], to = [2.7, -.75, -1.3];
  track(o, from, HIT, 420, -1, 0, 1.9, 13); track(o, HIT, to, 420, 0, 1, 2.3, 0);
  return { data: new Float32Array(o), labels: [{ id: 'neutrino', at: from.map((v, a) => mix(v, HIT[a], .3)), t: -.8 }, { id: 'muon', at: to.map((v, a) => mix(HIT[a], v, .74)), t: .74 }] };
}

export function tankCloud(n) {
  const { r, h, vertex: V, dir: D, track: L, tmax } = TANK, big = n > 30000, cols = big ? 46 : 32, rows = big ? 18 : 13, rand = rng(9);
  const pitch = 2 * h / rows, S = []; // sensors: centre, inward axis
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = (i + (j % 2) / 2) / cols * 6.283185; S.push([Math.sin(a) * r, -h + (j + .5) * pitch, -Math.cos(a) * r, -Math.sin(a), 0, Math.cos(a)]); }
  for (const s of [-1, 1]) for (let k = 0; k * pitch < r - pitch * .5; k++) { const R = k * pitch, m = Math.max(1, Math.round(6.283185 * R / pitch)); for (let i = 0; i < m; i++) S.push([Math.sin(i / m * 6.283185) * R, s * h, Math.cos(i / m * 6.283185) * R, 0, -s, 0]); }

  /* fly the photons */
  const e1 = norm(cross(D, [0, 1, 0])), e2 = cross(D, e1), m = Math.floor(n * .15), fx = [], q = new Float32Array(S.length), when = new Float32Array(S.length);
  for (let i = 0; i < m; i++) {
    const s = rand() * L, f = rand() * 6.283185, o = V.map((v, a) => v + D[a] * s), d = D.map((v, a) => v * COS + (e1[a] * Math.cos(f) + e2[a] * Math.sin(f)) * SIN);
    const A = d[0] * d[0] + d[2] * d[2], B = o[0] * d[0] + o[2] * d[2], C = o[0] * o[0] + o[2] * o[2] - r * r;
    let l = (-B + Math.sqrt(B * B - A * C)) / A; if (d[1]) l = Math.min(l, ((d[1] > 0 ? h : -h) - o[1]) / d[1]);
    fx.push(...o, ...d, s, l, 1.25, 1);
    const p = o.map((v, a) => v + d[a] * l); let best = -1, bd = pitch * .56;
    for (let k = 0; k < S.length; k++) { const x = Math.hypot(S[k][0] - p[0], S[k][1] - p[1], S[k][2] - p[2]); if (x < bd) { bd = x; best = k; } }
    if (best >= 0) { q[best]++; when[best] += s + l * 1.33; }
  }
  const top = [...q].sort((a, b) => b - a)[Math.floor(S.length * .02)] || 1;

  /* domes */
  const out = makeCloud(n), frame = Math.floor(n * .07), per = Math.floor((n - frame) / S.length), R = pitch * .4; let u = 0;
  S.forEach((s, k) => {
    const a = [s[3], s[4], s[5]], t1 = norm(cross(a, Math.abs(a[1]) > .5 ? [1, 0, 0] : [0, 1, 0])), t2 = cross(a, t1), lit = clamp(q[k] / top, 0, 1), on = lit > .16 ? mix(.45, 1, lit) : 0, time = q[k] ? when[k] / q[k] : 0;
    for (let i = 0; i < per; i++, u++) {
      const w = Math.sqrt((i + .5) / per), f = i * 2.399963, z = Math.sqrt(1 - w * w);
      for (let c = 0; c < 3; c++) { const side = t1[c] * Math.cos(f) * w + t2[c] * Math.sin(f) * w; out.pos[u * 3 + c] = s[c] + side * R + a[c] * z * R * .8; out.nor[u * 4 + c] = (side + a[c] * z) * 126; }
      out.nor[u * 4 + 3] = 127; out.dat.set([255, on * 255, clamp(time / tmax, 0, 1) * 255, ((i * .618034) % 1) * 255], u * 4);
    }
  });
  /* rim of the vessel */
  for (; u < n; u++) { const f = rand() * 6.283185, s = rand() < .5 ? -1 : 1, rr = r * 1.06; out.pos.set([Math.sin(f) * rr, s * h * 1.05, Math.cos(f) * rr], u * 3); out.dat.set([120, 0, 0, 0], u * 4); }

  /* graph: every lit sensor joined to its nearest lit neighbours, drawn in order of arrival */
  const hit = S.map((s, k) => k).filter(k => q[k] / top > .16), edges = [], seen = new Set(), at = k => [0, 1, 2].map(c => S[k][c] + S[k][c + 3] * pitch * .34);
  for (const k of hit) {
    const near = hit.filter(j => j !== k).map(j => [Math.hypot(S[j][0] - S[k][0], S[j][1] - S[k][1], S[j][2] - S[k][2]), j]).sort((a, b) => a[0] - b[0]);
    for (const [, j] of [...near.slice(0, 4), near[9], near[17]].filter(Boolean)) { const id = k < j ? k + '-' + j : j + '-' + k; if (seen.has(id)) continue; seen.add(id); const o = clamp((when[k] / q[k] - .8) / 1.4, 0, 1); edges.push(...at(k), o, ...at(j), o); }
  }

  const back = V.map((v, a) => v - D[a] * 1.75), end = V.map((v, a) => v + D[a] * L);
  track(fx, back, V, 420, -.9, 0, 1.9, 12); track(fx, V, end, 260, 0, L, 2.6, 0);
  const ringAt = V.map((v, a) => v + (D[a] * COS + e2[a] * -SIN) * 1.3);
  return { cloud: out, fx: { data: new Float32Array(fx), edges: new Float32Array(edges), labels: [{ id: 'neutrino2', at: back.map((v, a) => mix(v, V[a], .1)), t: -.8, off: .5 }, { id: 'light', at: ringAt, t: 1.0, off: 1.9 }] }, hits: hit.length };
}
