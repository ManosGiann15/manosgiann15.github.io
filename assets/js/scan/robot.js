/* Humanoid robot as a signed distance function. Metres, x lateral, y up from the floor, facing +z.
   1.72 m tall with adult proportions: smooth shells, a blank face and exposed darker joints. */
import { box, cone2, capsule, cylX, ellipsoid, sphere, smin, smax, clamp, sampleSurface } from './sdf.js';

export const SHOULDER = [.222, 1.375], ELBOW = [.236, 1.088];
const BONE = { body: 0, head: 1, upper: 2, fore: 3 }; // right arm adds 2
let joint = 0; // set by the last evaluation: 1 on a joint, 0 on a shell

/* body lofted through sections: y, half width, half depth, centre z */
const EDGE = .013; // rounding of the shell rims
const loft = S => (x, y, z) => {
  const n = S.length - 1, yc = clamp(y, S[0][0] + EDGE, S[n][0] - EDGE);
  let i = 0; while (i < n - 1 && yc > S[i + 1][0]) i++;
  const a = S[i], b = S[i + 1], p = S[Math.max(0, i - 1)], q = S[Math.min(n, i + 2)], h = b[0] - a[0], t = (yc - a[0]) / h, t2 = t * t, t3 = t2 * t;
  const at = k => { // cubic through the sections, so the shells have no creases
    const m0 = i ? (b[k] - p[k]) / (b[0] - p[0]) * h : b[k] - a[k], m1 = i < n - 1 ? (q[k] - a[k]) / (q[0] - a[0]) * h : b[k] - a[k];
    return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
  };
  const w = at(1) - EDGE, d = at(2) - EDGE, px = Math.abs(x) / w, pz = Math.abs(z - at(3)) / d, k = Math.pow(Math.pow(px, 2.35) + Math.pow(pz, 2.35), 1 / 2.35) || 1e-6;
  const r = (k - 1) * Math.min(w, d) * .92, dy = Math.abs(y - yc);
  return (dy > 0 ? (r > 0 ? Math.sqrt(r * r + dy * dy) : dy) : r) - EDGE;
};
const chest = loft([[1.09, .098, .078, .004], [1.17, .12, .091, .006], [1.27, .15, .106, .012], [1.35, .172, .108, .01], [1.41, .15, .088, 0], [1.448, .085, .062, -.006]]);
const pelvis = loft([[.872, .07, .07, 0], [.905, .128, .086, 0], [.965, .134, .088, 0], [1.0, .108, .074, 0]]);
const thigh = loft([[.535, .05, .054, .008], [.6, .057, .064, .01], [.72, .069, .078, .006], [.82, .073, .08, 0], [.862, .058, .062, 0]]);
const shin = loft([[.125, .031, .034, -.012], [.2, .037, .042, -.014], [.32, .05, .06, -.018], [.4, .051, .057, -.008], [.438, .042, .046, .002]]);
const seam = (d, g, w) => smax(d, -(Math.abs(g) - w), .006); // panel line cut into a shell

function head(x, y, z) {
  let d = ellipsoid(x, y - 1.612, z - .008, .081, .112, .096);
  d = smin(d, ellipsoid(x, y - 1.56, z - .03, .058, .07, .062), .05);           // jaw
  const e = Math.max(d - .0005, Math.abs(z - .018 - (y - 1.6) * .12) - .0022);     // seam around the face plate
  return Math.max(d, -Math.max(e, -.007 - d));
}
function upperArm(x, y, z) {
  let d = cone2(x, y, z, .225, 1.352, 0, .235, 1.152, 0, .056, .043);
  d = smin(d, ellipsoid(x - .226, y - 1.372, z, .058, .06, .064), .04);
  return d;
}
function foreArm(x, y, z) {
  const d = cone2(x, y, z, .238, 1.04, 0, .24, .885, .002, .046, .033);
  return seam(d, y - .985, .002);
}
function hand(x, y, z) {
  let d = box(x - .241, y - .79, z - .004, .0165, .044, .037, .014);
  for (let i = 0; i < 4; i++) { const f = -.0265 + i * .0195, l = [.66, .645, .648, .672][i]; d = Math.min(d, cone2(x, y, z, .241, .752, f, .238, .712, f * 1.02, .0098, .0092), cone2(x, y, z, .237, .702, f * 1.02, .231, l + .008, f, .0092, .0078)); }
  return Math.min(d, cone2(x, y, z, .238, .805, .036, .229, .762, .062, .0115, .0098), cone2(x, y, z, .228, .752, .065, .222, .722, .069, .0098, .0085));
}

/* returns the distance; bone tells which segment is nearest */
let bone = 0;
export function robot(x0, y, z) {
  const x = Math.abs(x0), side = x0 < 0 ? 2 : 0;
  let d = 1e9; joint = 0; bone = 0;
  const put = (v, b, j) => { if (v < d) { d = v; bone = b; joint = j; } };
  if (y > 1.38) { put(head(x, y, z), BONE.head, 0); put(cone2(x, y, z, 0, 1.44, -.012, 0, 1.53, -.004, .043, .038), BONE.body, 1); }
  if (y > .98) {
    let c = chest(x, y, z);
    c = smax(c, -(sphere(x - .222, y - 1.375, z, .072)), .012);                  // socket for the shoulder
    c = seam(c, y - (1.215 + .035 * clamp(x / .1, 0, 1)), .0022);
    put(c, BONE.body, 0);
    put(sphere(x - .205, y - 1.375, z, .05), BONE.body, 1);
  }
  if (y > .8 && y < 1.25) {
    put(pelvis(x, y, z), BONE.body, 0);
    put(Math.min(cylX(x, y - 1.045, z, .044, .062, .01), capsule(x, y, z, 0, .99, 0, 0, 1.12, 0, .046), capsule(x, y, z, .052, .985, -.035, .06, 1.115, -.03, .0105), capsule(x, y, z, .052, .985, .035, .06, 1.115, .03, .0105)), BONE.body, 1);
  }
  if (x > .1 && y > .56) {
    put(upperArm(x, y, z), BONE.upper + side, 0);
    put(Math.min(cylX(x - .236, y - 1.088, z, .034, .036, .008), capsule(x, y, z, .235, 1.15, 0, .238, 1.04, 0, .024)), BONE.fore + side, 1);
    put(foreArm(x, y, z), BONE.fore + side, 0);
    put(capsule(x, y, z, .24, .88, .002, .241, .83, .003, .022), BONE.fore + side, 1);
    put(hand(x, y, z), BONE.fore + side, 1);
  }
  if (y < 1.0) {
    const lx = x - .088;
    put(sphere(lx, y - .872, z, .052), 0, 1);
    put(seam(thigh(lx, y, z), y - .77, .0022), 0, 0);
    put(Math.min(cylX(lx, y - .487, z + .002, .043, .044, .008), capsule(lx, y, z, 0, .55, 0, 0, .43, -.004, .032)), 0, 1);
    put(ellipsoid(lx, y - .487, z - .036, .03, .046, .02), 0, 0);                 // knee cap
    put(shin(lx, y, z), 0, 0);
    put(Math.min(capsule(lx, y, z, 0, .14, -.012, 0, .075, -.012, .024), cylX(lx, y - .083, z + .012, .026, .034, .006)), 0, 1);
    let f = ellipsoid(lx, y - .03, z - .05, .046, .05, .135);
    f = smin(f, ellipsoid(lx, y - .045, z + .02, .038, .05, .058), .04);
    put(smax(f, .004 - y, .008), 0, 0);
  }
  return d * .9;
}
export const partOf = (x, y, z) => { robot(x, y, z); return [bone, joint]; };

export const LO = [-.32, -.01, -.16], HI = [.32, 1.75, .22];
export function robotCloud(n) {
  const c = sampleSurface(robot, LO, HI, n, 31, .0012), rings = Math.floor(n * .045);
  for (let i = 0; i < n; i++) {
    const [b, j] = partOf(c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]);
    c.dat[i * 4] = j ? 120 : 255; c.dat[i * 4 + 1] = b * 40; c.dat[i * 4 + 2] = 0;
  }
  /* a few floor rings carry the lidar floor over and give the feet something to stand on */
  for (let k = 0; k < rings; k++) { const i = n - 1 - k, r = [.36, .5, .66][k % 3], a = k * 2.399963; c.pos.set([Math.sin(a) * r, 0, Math.cos(a) * r], i * 3); c.nor.set([0, 0, 0, 0], i * 4); c.dat.set([105, 0, 0, 0], i * 4); }
  return c;
}
