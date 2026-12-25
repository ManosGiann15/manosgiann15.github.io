/* Right human femur as a signed distance function. Centimetres, y up from the knee,
   medial at +x, anterior at +z. Landmark positions follow typical adult proportions
   (46 cm long, 4.8 cm head, 127 degree neck angle). Illustrative, not from a patient. */
import { clamp, mix, smooth, smin, smax, capsule, cone2, ellipsoid, sphere, sampleSurface, noise3 } from './sdf.js';

export const LO = [-8, -.6, -5.4], HI = [5, 46.8, 4.6];

/* shaft centre line: leans laterally going up and bows forward */
const axX = y => -.2 - 4.0 * smooth(-2, 46, y) - .3 * smooth(26, 40, y);
const axZ = y => 1.05 * Math.sin(clamp((y - 4) / 34, 0, 1) * Math.PI) - .1;

export function femur(x, y, z) {
  /* shaft: oval, flaring into the knee, with the linea aspera along the back */
  const yc = clamp(y, 3.4, 39.6), sx = x - axX(yc), sz = z - axZ(yc);
  const flare = smooth(19, 4.2, yc), prox = smooth(28, 38.5, yc);
  const rx = 1.34 + Math.pow(flare, 1.9) * 2.35 + prox * .72, rz = 1.4 + Math.pow(flare, 1.9) * .75 + prox * .42;
  const k = Math.sqrt((sx / rx) * (sx / rx) + (sz / rz) * (sz / rz)) || 1e-5;
  const g = Math.sqrt((sx / (rx * rx)) ** 2 + (sz / (rz * rz)) ** 2) || 1e-5;
  let d = Math.max((k * (k - 1)) / g, -Math.min(rx, rz));
  const la = smooth(8.5, 17, yc) * smooth(37, 29, yc);
  if (la > 0) { const lx = Math.max(Math.abs(sx) - .12, 0), lz = sz + rz * .98 - 1.7 * (1 - la); d = smin(d, Math.sqrt(lx * lx + lz * lz) - .3, 1.1); }
  const cap = Math.abs(y - yc) - .9;
  d = d > 0 ? Math.hypot(d, Math.max(cap, 0)) : Math.max(d, cap);

  if (y > 26) {
    /* neck, oval in section and flaring into the trochanters */
    d = smin(d, cone2(x, y, z * .94, -4.5, 39.7, -.05, -1.5, 42.55, .72, 2.3, 1.5), 2.6);
    /* greater trochanter: broad lateral block whose tip leans back over the fossa */
    let gt = ellipsoid(x + 5.05, y - 40.3, z + .1, 1.6, 2.9, 2.0);
    gt = smin(gt, cone2(x, y, z, -5.55, 41.0, -.5, -5.35, 42.55, -1.0, 1.45, 1.0), 1.8);
    d = smin(d, gt, 1.6);
    /* crest between the trochanters, then the lesser trochanter */
    d = smin(d, capsule(x, y, z, -4.9, 41.6, -1.5, -3.5, 37.2, -1.55, .5), 1.9);
    d = smin(d, cone2(x, y, z, -3.9, 35.9, -.35, -2.75, 36.5, -1.75, 1.5, .62), 1.9);
    d = smax(d, -sphere(x + 4.0, y - 42.9, z + 1.75, .95), 1.5);
    /* head, just over half a sphere proud of the neck, with the fovea */
    let hd = sphere(x + .35, y - 43.7, z - 1.0, 2.42);
    hd = smax(hd, -sphere(x - 2.2, y - 44.1, z - .5, .42), .5);
    d = smin(d, hd, .7);
  }
  if (y < 16) {
    /* condyles: rounded discs that project back, the medial one longer */
    const mc = ellipsoid((x - 2.2) + (z + 1) * .1, y - 2.95, z + 1.0, 1.72, 2.95, 3.3);
    const lc = ellipsoid((x + 2.3) - (z + 1) * .06, y - 3.05, z + .7, 1.75, 2.95, 3.2);
    d = smin(d, mc, 2.0); d = smin(d, lc, 2.0);
    /* patellar surface joining them in front */
    d = smin(d, ellipsoid(x + .2, y - 3.7, z - 1.0, 3.35, 2.9, 1.75), 1.8);
    /* epicondyles are low swellings, the medial one carries the adductor tubercle */
    d = smin(d, ellipsoid(x - 3.15, y - 5.0, z + .45, .95, 1.55, 1.25), 1.9);
    d = smin(d, ellipsoid(x + 3.3, y - 4.7, z + .35, .85, 1.35, 1.2), 1.9);
    /* popliteal hollow, intercondylar notch from behind and below, patellar groove in front */
    d = smax(d, -ellipsoid(x, y - 8.2, z + 4.3, 2.4, 3.6, 2.1), 2.0);
    d = smax(d, -ellipsoid(x - .02, y - 1.2, z + 2.9, 1.0, 3.3, 3.3), .8);
    d = smax(d, -capsule(x, y, z, -.3, -1.5, 4.1, -.3, 5.2, 4.75, 1.75), 1.9);
  }
  return d * .9;
}

/* left edge of the scanner's field of view, which follows the bone */
export const winX = y => axX(clamp(y, 5, 41)) * .62 - 6.7;

/* CT-like density: dense cortex, struts in the ends, marrow in the shaft, muscle and fat around */
export function density(x, y, z) {
  const d = femur(x, y, z);
  if (d > .05) {
    const wx = noise3(x * .3 + 9, y * .08, z * .3) * 1.2, a = noise3(x * .42 + wx, y * .1, z * .42 + wx);
    const septum = smooth(.0, .07, Math.abs(a - .5)), grain = noise3(x * 5, y * 5, z * 5);
    return mix(.16, .36, septum) + .05 * (grain - .5);
  }
  const shaft = smooth(8, 15, y) * smooth(38.5, 32, y);
  const wall = mix(.13, .55, shaft), inner = smooth(-wall - .12, -wall + .06, d);
  const n = noise3(x * 3.6, y * 2.2, z * 3.6), strut = smooth(.36, .7, n) * .34 + .16 * noise3(x * 8, y * 8, z * 8);
  const core = mix(.3 + strut, .14 + .05 * n, shaft);
  return clamp(mix(core, 1, inner), 0, 1);
}

export function femurCloud(n) { return sampleSurface(femur, LO, HI, n, 11, .02); }

/* stack of axial slices for the CT plane */
export const VOL = { z0: -7.1, size: 13.4, y0: -.4, y1: 46.6 };
export function femurVolume(w, h) {
  const v = new Uint8Array(w * w * h);
  for (let k = 0, i = 0; k < h; k++) { const y = mix(VOL.y0, VOL.y1, (k + .5) / h), x0 = winX(y);
    for (let j = 0; j < w; j++) for (let a = 0; a < w; a++) v[i++] = density(x0 + VOL.size * (a + .5) / w, y, VOL.z0 + VOL.size * (j + .5) / w) * 255; }
  return { w, h, data: v };
}
