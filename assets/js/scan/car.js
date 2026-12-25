/* Formula Student car as a signed distance function. Metres, x lateral, y up, nose at +z.
   Proportions follow the 2025 Prom Racing car: needle nose, wide front wing, tall boxed rear wing. */
import { box, capsule, cylX, smin, smax, ellipsoid, clamp } from './sdf.js';

export const CAR_LO = [-.76, 0, -1.5], CAR_HI = [.76, 1.27, 1.66];

/* monocoque sections: z, half width, half height, centre height */
const S = [[-.82, .17, .15, .33], [-.45, .25, .21, .37], [-.1, .27, .225, .375], [.25, .25, .215, .385], [.6, .2, .18, .375], [1.0, .145, .125, .32], [1.36, .09, .07, .25], [1.5, .06, .04, .225]];
function hull(x, y, z) {
  const zc = clamp(z, S[0][0], S[7][0]);
  let i = 0; while (i < 6 && zc > S[i + 1][0]) i++;
  const a = S[i], b = S[i + 1]; let t = (zc - a[0]) / (b[0] - a[0]); t = t * t * (3 - 2 * t) * .35 + t * .65;
  const w = a[1] + (b[1] - a[1]) * t, h = a[2] + (b[2] - a[2]) * t, c = a[3] + (b[3] - a[3]) * t, r = Math.min(w, h) * .55;
  const qx = Math.abs(x) - w + r, qy = Math.abs(y - c) - h + r, ox = Math.max(qx, 0), oy = Math.max(qy, 0);
  const d2 = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r, dz = Math.abs(z - zc);
  return d2 > 0 ? Math.sqrt(d2 * d2 + dz * dz) * .92 : Math.max(d2, dz) * .92;
}
/* thin wing element: chord along z, pitched about x */
function wing(x, y, z, cy, cz, span, chord, th, s, c) {
  const py = y - cy, pz = z - cz;
  return box(x, py * c - pz * s, py * s + pz * c, span, th, chord, th * .9);
}
function wheel(x, y, z, cx, cz) {
  const px = x - cx, py = y - .205, pz = z - cz;
  let d = cylX(px, py, pz, .205, .095, .035);
  d = smax(d, -cylX(px - .085, py, pz, .132, .05, .01), .012);
  return Math.min(d, cylX(px - .02, py, pz, .045, .06, .01));
}

/* distance to an axis-aligned box, zero inside */
function near(x, y, z, hx, hy, hz) {
  const a = Math.max(Math.abs(x) - hx, 0), b = Math.max(Math.abs(y) - hy, 0), c = Math.max(Math.abs(z) - hz, 0);
  return Math.sqrt(a * a + b * b + c * c);
}

/* rough reflectivity: tyres return little, bodywork a lot */
export function carTone(x, y, z) {
  const ax = Math.abs(x);
  if (ax > .48 && y < .43) for (const [cx, cz] of [[.61, .775], [.59, -.765]]) {
    const r = Math.hypot(y - .205, z - cz);
    if (Math.abs(ax - cx) < .11 && r < .22) return r > .13 ? .5 : 1.05;
  }
  return hull(ax, y, z) < .02 ? 1.22 : 1;
}

export function car(x0, y, z) {
  const x = Math.abs(x0);
  let d = hull(x, y, z);
  /* cockpit opening and the shroud behind the driver */
  d = smax(d, -ellipsoid(x, y - .62, z - .02, .19, .24, .42), .03);
  d = smin(d, box(x, y - .6 - (z + .52) * .3, z + .56, .12, .16, .17, .08), .09);
  /* side pods and rear drivetrain */
  d = smin(d, box(x - .36, y - .27, z + .28, .13, .15, .36, .07), .05);
  d = Math.min(d, box(x, y - .3, z + .92, .16, .12, .16, .04));
  /* Each group is skipped when its bounding box is already further away than d, which is exact. */
  if (near(x, y - .81, z + .63, .26, .33, .25) < d) d = Math.min(d, capsule(x, y, z, .24, .5, -.42, .17, 1.05, -.44, .017), capsule(x, y, z, .17, 1.05, -.44, 0, 1.13, -.44, .017), capsule(x, y, z, .15, 1.0, -.45, .14, .5, -.86, .013));
  if (near(x, y - .6, z - .29, .22, .13, .03) < d) d = Math.min(d, capsule(x, y, z, .2, .5, .3, .11, .69, .28, .015), capsule(x, y, z, .11, .69, .28, 0, .71, .28, .015));
  /* wheels */
  if (near(x - .61, y - .205, z - .775, .1, .21, .21) < d) d = Math.min(d, wheel(x, y, z, .61, .775));
  if (near(x - .59, y - .205, z + .765, .1, .21, .21) < d) d = Math.min(d, wheel(x, y, z, .59, -.765));
  /* wishbones */
  if (near(x - .34, y - .265, z - .75, .2, .15, .22) < d) d = Math.min(d,
    capsule(x, y, z, .16, .2, .95, .52, .13, .775, .012), capsule(x, y, z, .2, .2, .55, .52, .13, .775, .012),
    capsule(x, y, z, .16, .38, .95, .52, .3, .775, .012), capsule(x, y, z, .2, .4, .55, .52, .3, .775, .012));
  if (near(x - .34, y - .255, z + .75, .18, .15, .22) < d) d = Math.min(d,
    capsule(x, y, z, .18, .2, -.95, .5, .13, -.765, .012), capsule(x, y, z, .22, .2, -.55, .5, .13, -.765, .012),
    capsule(x, y, z, .18, .38, -.95, .5, .3, -.765, .012), capsule(x, y, z, .22, .38, -.55, .5, .3, -.765, .012));
  /* front wing */
  if (near(x, y - .155, z - 1.32, .71, .135, .31) < d) d = Math.min(d,
    wing(x, y, z, .075, 1.42, .69, .17, .011, -.07, .9975), wing(x - .44, y, z, .15, 1.21, .25, .085, .009, -.36, .933), wing(x - .47, y, z, .235, 1.09, .22, .065, .008, -.62, .785),
    box(x - .695, y - .15, z - 1.32, .009, .125, .3, .008), capsule(x, y, z, .06, .2, 1.42, .06, .08, 1.42, .012));
  /* rear wing */
  if (near(x, y - .81, z + 1.12, .52, .43, .35) < d) d = Math.min(d,
    wing(x, y, z, .74, -1.02, .5, .19, .013, -.14, .99), wing(x, y, z, .87, -1.25, .5, .11, .011, -.56, .828), wing(x, y, z, 1.03, -1.37, .5, .085, .010, -.85, .527),
    box(x - .505, y - .92, z + 1.13, .009, .31, .33, .008), capsule(x, y, z, .12, .4, -.95, .12, .73, -1.02, .014));
  return d;
}
