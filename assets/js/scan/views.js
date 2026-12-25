/* Camera and layout for each scene, shared by the worker (sampling order, frustum) and the renderer.
   Every scene is expressed in camera space at a similar depth, so morphing needs no camera move. */
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const Sc = s => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
const Rx = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const Ry = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const Rz = a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const chain = (...m) => m.reduce(mul);
const rad = d => d * Math.PI / 180;

/* the track the sensor is standing on */
export const TRACK = {
  path: [[-5.5, 6], [-3.2, 1.5], [-.9, -3], [1.6, -7.4], [3.4, -12.5], [2.4, -18.5], [-2.4, -23.5], [-9, -26.5], [-17, -27]],
  half: 1.75, gap: 2.55,
  car: { x: 1.25, z: -6.7, yaw: rad(-29) },
};

export const VIEWS = {
  lidar: {
    wide: { eye: [-1.0, 3.3, 3.3], at: [.75, .16, -6.6], fov: 28.5, shift: [.33, -.05], px: 1.75 },
    tall: { eye: [-.6, 4.4, 5.2], at: [.9, .1, -6.6], fov: 44, shift: [0, .3], px: 1.5, mask: [.52, .61] },
  },
  robot: {
    wide: { fov: 24, shift: [.36, -.03], scale: 2.12, elev: 5, px: 1.5 },
    tall: { fov: 24, shift: [0, .4], scale: 1.13, elev: 5, px: 1.15, mask: [.39, .47] },
  },
  water: {
    wide: { fov: 24, shift: [.36, .02], scale: .8, px: 1.5 },
    tall: { fov: 24, shift: [0, .42], scale: .43, px: 1.15, mask: [.42, .5] },
  },
  tank: {
    wide: { fov: 24, shift: [.36, -.01], scale: .8, elev: 13, px: 1.45 },
    tall: { fov: 24, shift: [0, .42], scale: .41, elev: 13, px: 1.1, mask: [.42, .5] },
  },
  femur: {
    wide: { fov: 24, shift: [.28, -.05], scale: .0765, elev: 17, px: 1.5, zoom: .85 },
    tall: { fov: 24, shift: [.0, .4], scale: .041, elev: 17, px: 1.15, zoom: .55, mask: [.39, .47] },
  },
};

/* CT sweep: height of the slice, lingering at the hip and the knee and quick along the shaft */
const KEYS = [[0, 47.8], [.12, 47.8], [.2, 45.4], [.44, 34], [.6, 12.5], [.86, -1.2], [1, -1.2]];
export function sliceY(p) {
  let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
  const [a, ya] = KEYS[i], [b, yb] = KEYS[i + 1]; return ya + (yb - ya) * Math.min(1, Math.max(0, (p - a) / (b - a)));
}
const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };

export function matrix(name, form, p = 0) {
  const v = VIEWS[name][form];
  if (name === 'lidar') {
    const dx = v.at[0] - v.eye[0], dy = v.at[1] - v.eye[1], dz = v.at[2] - v.eye[2];
    return chain(Rx(-Math.atan2(dy, Math.hypot(dx, dz))), Ry(Math.atan2(dx, -dz)), T(-v.eye[0], -v.eye[1], -v.eye[2]));
  }
  if (name === 'robot') return chain(T(0, 0, -10), Rx(rad(v.elev)), Ry(rad(-38 + 62 * p)), Sc(v.scale), T(0, -.86, 0));
  if (name === 'water') return chain(T(0, 0, -10), Rx(rad(6)), Ry(rad(-10 + 20 * p)), Sc(v.scale * (1 + .22 * ease(.05, .5, p))), T(-.25, .05, 0));
  if (name === 'tank') {
    const near = ease(.52, .8, p); // lean in on the ring as the graph forms
    return chain(T(0, 0, -10), Rx(rad(v.elev)), Ry(rad(16 - 26 * p)), Sc(v.scale * (1 + .55 * near)), T(-.5 * near, -.06 * near, .5 * near));
  }
  if (name === 'femur') {
    const near = ease(.04, .24, p) * (1 - ease(.8, .98, p));
    return chain(T(0, 0, -10), Rx(rad(v.elev)), Rz(rad(-4)), Ry(rad(-30 + 78 * p)), Sc(v.scale * (1 + v.zoom * near)), T(1.9 + .3 * near, -(23 + (Math.min(36.5, Math.max(9.5, sliceY(p))) - 23) * near), 0));
  }
}
