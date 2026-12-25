/* One point cloud, morphed between scenes in the vertex shader. Draws only when something changed. */
import * as THREE from '../../three/three.module.min.js';
import { VIEWS, matrix, sliceY } from './views.js';
import { VOL, winX } from './femur.js';

const vert = /* glsl */`
attribute vec4 aNA, aDA, aNB, aDB, aSeed;
attribute vec3 aPB;
uniform mat4 uMA, uMB;
uniform vec4 uSliceA, uSliceB;      // femur: on, height, band, ghost. Negative x picks another scene's rules, see look()
uniform vec3 uColA, uColB, uAmber, uTeal, uYellow, uBlue, uMask;
uniform vec2 uPxA_B, uSweep, uMaskDir;
uniform float uT, uK, uAlpha, uKeep, uFoot;
varying vec4 vCol;

/* robot: every point belongs to one rigid segment, turned about the elbow, then the shoulder */
void turn(inout vec3 p, inout vec3 n, vec2 pivot, float a) {
  float c = cos(a), s = sin(a); mat2 m = mat2(c, -s, s, c);   // about the x axis, positive lifts forward
  p.yz = m * (p.yz - pivot) + pivot; n.yz = m * n.yz;
}
void pose(inout vec3 p, inout vec4 nor, float code, vec4 s) {
  if (s.x > -3.5) return;
  float b = floor(code * 6.375 + .5), side = step(3.5, b), r = clamp(s.y * 1.25 - side * .25, 0., 1.); b -= side * 2.;
  r = r * r * (3. - 2. * r); vec3 n = nor.xyz;
  if (abs(b - 1.) < .1) { float c = cos(s.z), q = sin(s.z); mat2 m = mat2(c, -q, q, c); p.xz = m * p.xz; n.xz = m * n.xz; }
  if (b > 2.5) turn(p, n, vec2(1.088, 0.), .16 + 1.25 * r);
  if (b > 1.5) turn(p, n, vec2(1.375, 0.), -.06 + .42 * r);
  nor.xyz = n;
}

/* returns colour in rgb and visibility in a */
vec4 look(vec3 obj, vec4 mv, vec4 nor, vec4 dat, mat4 m, vec3 base, vec4 slice, out float size) {
  float vis = 1., tone = dat.x; size = 1.;
  if (nor.w > .5) {
    vec3 n = normalize(mat3(m) * nor.xyz), v = normalize(-mv.xyz);
    float f = dot(n, v);
    float key = max(dot(n, normalize(vec3(-.62, .52, .6))), 0.), fill = max(dot(n, normalize(vec3(.85, .05, .3))), 0.);
    tone = .1 + .86 * pow(key, 1.15) + .16 * fill + .34 * pow(1. - clamp(f, 0., 1.), 3.5);
    /* stippling: a dot prints only where the tone outranks it */
    vis = smoothstep(-.02, .1, f) * smoothstep(dat.w - .05, dat.w + .05, tone * 1.12);
    size = .8 + .42 * tone;
    float raw = clamp(tone, 0., 1.1);
    tone = (.42 + .62 * tone) * dat.x;
    /* small or detailed objects keep every dot and carry their shading in brightness instead */
    if (slice.x < -2.5 && slice.x > -3.5) { vis = smoothstep(-.02, .12, f); size = 1.5; tone = mix(mix(.13, 1.16, pow(raw, .85)) * (.22 + dat.x), mix(.5, 1.12, raw) * dat.x, dat.y); }
    else if (slice.x < -.5 && slice.x > -1.5) { vis = smoothstep(.0, .15, f); size = .9; tone = .2 + .75 * raw; }
  } else {
    vis = 1. - dat.w; size = .82 + .5 * max(dat.y, step(.33, dat.x) * dat.x);
  }
  vec3 c = base;
  if (slice.x < -3.5) c = base;
  else if (slice.x < -2.5) c = mix(base, mix(uYellow, uBlue, dat.z), dat.y);           // track: cones in team colours
  else if (slice.x < -1.5) {                                                       // water: shell thins out to show the nucleus
    float shell = step(.75, dat.z), core = step(.5, dat.y), struck = step(.25, dat.z) * core;
    vis *= mix(1., .16, shell * slice.y) * mix(1., slice.y, core);
    c = mix(c, uTeal, struck * slice.z); tone = mix(tone, 1.1, struck * slice.z);
    c = mix(c, uTeal * .8, shell * slice.y * .35);
  } else if (slice.x < -.5) {                                                      // tank: a sensor turns amber when light reaches it
    float on = dat.y * smoothstep(0., .035, slice.y - dat.z) * step(.01, dat.y);
    c = mix(c, uAmber, min(on * 1.6, 1.)); tone = mix(tone * .8, .62 + .45 * tone + .2 * on, step(.01, on));
    vis *= mix(mix(.8, .42, slice.z), 1., step(.01, on)); size *= 1. + .6 * step(.01, on);
  }
  if (slice.x > .001) {
    float d = obj.y - slice.y, above = smoothstep(0., .25, d), band = exp(-d * d / slice.z) * slice.x;
    vis *= mix(1., slice.w, above * slice.x);
    c = mix(c, uTeal, clamp(band + .55 * above * slice.x, 0., 1.));
    tone = mix(tone, 1., band * .7);
  }
  return vec4(c * min(tone, 1.18), vis);
}

void main() {
  vec3 oa = position, ob = aPB; vec4 na = aNA, nb = aNB;
  pose(oa, na, aDA.y, uSliceA); pose(ob, nb, aDB.y, uSliceB);
  vec4 a = uMA * vec4(oa, 1.), b = uMB * vec4(ob, 1.);
  float spread = .55, e = clamp(uT * (1. + spread) - aSeed.x * spread, 0., 1.);
  e = e * e * e * (e * (e * 6. - 15.) + 10.);
  vec3 p = mix(a.xyz, b.xyz, e);
  float air = sin(3.14159 * e);
  p += (aSeed.yzw - .5) * vec3(.5, .42, .8) * air;
  p.y += air * .22;

  float sa, sb;
  vec4 la = look(position, a, na, aDA, uMA, uColA, uSliceA, sa), lb = look(aPB, b, nb, aDB, uMB, uColB, uSliceB, sb);
  /* load sweep: the sensor turns once and lights each azimuth as it passes */
  if (uSweep.x < 1.) {
    float az = fract((atan(position.x, -position.z) + 2.2) / 6.28318), d = uSweep.x * 1.08 - az;
    la.a *= smoothstep(0., .004, d); la.rgb *= 1. + 1.1 * exp(-d * 26.);
  }
  vec4 l = mix(la, lb, e);
  l.a = mix(l.a, max(l.a, .5), air * .6);

  gl_Position = projectionMatrix * vec4(p, 1.);
  float px = mix(uPxA_B.x, uPxA_B.y, e) * mix(sa, sb, e) * clamp(10. / max(-p.z, .1), .62, 2.) * uK;
  vec2 ndc = gl_Position.xy / gl_Position.w; float s = dot(ndc, uMaskDir) * .5 + .5;
  l.a *= mix(1., smoothstep(-.96, -.74, ndc.y), uFoot);          // calm strip behind the caption
  l.a *= mix(uMask.x * (1. - mix(aDA.y, aDB.y, e)), 1., smoothstep(uMask.y, uMask.z, s)) * uAlpha * step(aSeed.y, uKeep);
  /* dots thinner than a pixel dim instead of shrinking */
  l.a *= min(px / 1.1, 1.); 
#ifdef OCCLUDE
  /* depth-only pass: wide dots just under the robot's surface hide whatever is behind it */
  float rob = step(uSliceA.x, -3.5) * (1. - e) + step(uSliceB.x, -3.5) * e; vec4 nn = e < .5 ? na : nb; mat4 mm = uMA; if (e >= .5) mm = uMB;
  l.a = rob > .985 && nn.w > .5 && dot(normalize(mat3(mm) * nn.xyz), normalize(-p)) > .02 ? 1. : 0.;
  gl_Position = projectionMatrix * vec4(p - vec3(0., 0., .06), 1.); px = 3.6 * uK;
#endif
  gl_PointSize = l.a < .004 ? 0. : max(px, 1.1) + .8;
  if (l.a < .004) gl_Position = vec4(2., 2., 2., 1.);
  vCol = l;
}`;
const frag = /* glsl */`
varying vec4 vCol;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q);
  float a = vCol.a * (1. - smoothstep(.35, 1., r));
  if (a < .01) discard;
  gl_FragColor = vec4(vCol.rgb, a);
}`;

/* tracks and photons: each point leaves its origin at its own start time and flies until it lands */
const fxVert = /* glsl */`
attribute vec3 aDir; attribute vec4 aInfo;
uniform mat4 uM; uniform float uTime, uA, uK, uTail; uniform vec3 uTeal; uniform vec2 uMaskX; varying vec4 vCol;
void main() {
  float d = (uTime - aInfo.x) * .752, light = aInfo.w;
  vec4 v = uM * vec4(position + aDir * clamp(d, 0., aInfo.y), 1.);
  gl_Position = projectionMatrix * v;
  float a = smoothstep(0., .02, d) * mix(1., (1. - smoothstep(0., .22, d - aInfo.y)) * .8, light);
  a *= mix(mix(1., .45, smoothstep(.0, .5, uTime) * uTail), 1., light) * uA;
  a *= smoothstep(uMaskX.x, uMaskX.y, gl_Position.x / gl_Position.w * .5 + .5);
  gl_PointSize = aInfo.z * uK * clamp(10. / -v.z, .6, 1.8) + .8;
  vCol = vec4(mix(vec3(.96, .95, .92), uTeal, light), a);
  if (a < .004) gl_Position = vec4(2., 2., 2., 1.);
}`;
const edgeVert = /* glsl */`
attribute float aO; uniform mat4 uM; uniform float uG; varying float vA;
void main() { vA = smoothstep(aO * .8, aO * .8 + .2, uG); gl_Position = projectionMatrix * uM * vec4(position, 1.); }`;
const edgeFrag = /* glsl */`
uniform float uA; varying float vA; void main() { gl_FragColor = vec4(vec3(.95, .93, .87), vA * uA * .62); }`;

const planeVert = /* glsl */`
uniform mat4 uM; uniform float uY; uniform vec3 uBox; varying vec2 vP;
void main() { vP = position.xy * .5 + .5; gl_Position = projectionMatrix * uM * vec4(uBox.x + uBox.z * vP.x, uY, uBox.y + uBox.z * vP.y, 1.); }`;
const planeFrag = /* glsl */`
precision highp sampler3D;
uniform sampler3D uVol; uniform float uH, uA; uniform vec3 uTeal; varying vec2 vP;
void main() {
  float d = texture(uVol, vec3(vP, clamp(uH, .004, .996))).r, r = length(vP - .5) * 2.;
  float w = fwidth(r), rim = 1. - smoothstep(w, w * 2.2, abs(r - .972));
  float inside = 1. - smoothstep(.96, .97, r);
  vec3 ct = mix(vec3(.05, .09, .12), vec3(.95, .97, .96), smoothstep(.1, .95, d));
  float a = inside * (.55 + .45 * smoothstep(.2, .5, d));
  gl_FragColor = vec4(mix(ct, uTeal, rim), max(a, rim * .85) * uA);
}`;

export function createScan(canvas, { reduced, form, points: N, feed, onVolume, onLabels }) {
  let F = form();
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 200);
  scene.matrixWorldAutoUpdate = false;

  const seed = new Float32Array(N * 4); let q = 1234567;
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  const col = Math.ceil(Math.sqrt(N));
  for (let i = 0; i < N; i++) { seed[i * 4] = .72 * (Math.floor(i / col) / col) + .28 * rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = rnd(); }

  const geo = new THREE.BufferGeometry(), v3 = (r, g, b) => new THREE.Vector3(r / 255, g / 255, b / 255);
  const AMBER = v3(246, 178, 60), TEAL = v3(53, 208, 186), INK = { lidar: v3(205, 214, 229), robot: v3(232, 236, 242), water: v3(226, 231, 238), tank: v3(196, 206, 221), femur: v3(238, 234, 224) };
  const off = () => new THREE.Vector4(0, 0, 1, 1);
  const U = {
    uMA: { value: new THREE.Matrix4() }, uMB: { value: new THREE.Matrix4() }, uSliceA: { value: off() }, uSliceB: { value: off() },
    uColA: { value: INK.lidar }, uColB: { value: INK.lidar }, uAmber: { value: AMBER }, uTeal: { value: TEAL }, uYellow: { value: v3(250, 208, 58) }, uBlue: { value: v3(66, 128, 240) },
    uMask: { value: new THREE.Vector3(.1, .3, .6) }, uMaskDir: { value: new THREE.Vector2(1, 0) }, uPxA_B: { value: new THREE.Vector2(2, 2) },
    uSweep: { value: new THREE.Vector2(reduced ? 1 : 0, 0) }, uT: { value: 0 }, uK: { value: 1 }, uAlpha: { value: 0 }, uFoot: { value: 0 }, uKeep: { value: 1 },
  };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: true, depthWrite: false }));
  pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
  const mask = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: 'varying vec4 vCol; void main() { vec2 q = gl_PointCoord - .5; if (dot(q, q) > .25) discard; gl_FragColor = vec4(0.); }', defines: { OCCLUDE: 1 }, colorWrite: false, depthTest: true, depthWrite: true }));
  mask.frustumCulled = false; mask.renderOrder = 0; scene.add(mask);
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));

  const P = { uM: { value: new THREE.Matrix4() }, uY: { value: 0 }, uBox: { value: new THREE.Vector3(0, VOL.z0, VOL.size) }, uVol: { value: null }, uH: { value: 0 }, uA: { value: 0 }, uTeal: { value: TEAL } };
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: P, vertexShader: planeVert, fragmentShader: planeFrag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
  plane.frustumCulled = false; plane.renderOrder = 1; plane.visible = false; scene.add(plane);

  /* per-scene tracks, photons and graph edges */
  const FX = {}, fxMat = extra => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, ...extra });
  function addFx(name, fx) {
    const f = { labels: fx.labels, u: { uM: { value: new THREE.Matrix4() }, uTime: { value: -2 }, uA: { value: 0 }, uK: U.uK, uTail: { value: 1 }, uTeal: { value: TEAL }, uMaskX: { value: new THREE.Vector2(.4, .5) }, uG: { value: 0 } } };
    const n = fx.data.length / 10, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), d = new Float32Array(n * 3), i4 = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { p.set(fx.data.subarray(i * 10, i * 10 + 3), i * 3); d.set(fx.data.subarray(i * 10 + 3, i * 10 + 6), i * 3); i4.set(fx.data.subarray(i * 10 + 6, i * 10 + 10), i * 4); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(d, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(i4, 4));
    f.objs = [new THREE.Points(g, fxMat({ uniforms: f.u, vertexShader: fxVert, fragmentShader: frag }))];
    if (fx.edges?.length) {
      const m = fx.edges.length / 4, e = new THREE.BufferGeometry(), ep = new Float32Array(m * 3), eo = new Float32Array(m);
      for (let i = 0; i < m; i++) { ep.set(fx.edges.subarray(i * 4, i * 4 + 3), i * 3); eo[i] = fx.edges[i * 4 + 3]; }
      e.setAttribute('position', new THREE.BufferAttribute(ep, 3)); e.setAttribute('aO', new THREE.BufferAttribute(eo, 1));
      f.objs.push(new THREE.LineSegments(e, fxMat({ uniforms: f.u, vertexShader: edgeVert, fragmentShader: edgeFrag })));
    }
    f.objs.forEach(o => { o.frustumCulled = false; o.renderOrder = 3; scene.add(o); });
    f.warm = true; FX[name] = f;
  }

  const clouds = {}; let bound = '';
  function bind(a, b) {
    if (bound === a + b) return; bound = a + b;
    const A = clouds[a], B = clouds[b];
    geo.setAttribute('position', A.pos); geo.setAttribute('aNA', A.nor); geo.setAttribute('aDA', A.dat);
    geo.setAttribute('aPB', B.pos); geo.setAttribute('aNB', B.nor); geo.setAttribute('aDB', B.dat);
    U.uColA.value = INK[a]; U.uColB.value = INK[b];
  }

  /* ---- state ---- */
  const S = { stops: [], s: 0, ts: 0, p: [], tp: [], alpha: 0, sweepT: 0, dirty: true, last: 0, slow: 0, ratio: 0 };
  const lerp = (a, b, t) => a + (b - a) * t;

  function size() {
    F = form();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    /* fine dots need the pixels: render at 2x even on 1x screens, within reason */
    S.ratio = S.ratio || Math.min(2, Math.max(devicePixelRatio || 1, Math.sqrt(9e6 / (w * h))));
    renderer.setPixelRatio(S.ratio); renderer.setSize(w, h, false);
    cam.aspect = w / h; U.uK.value = S.ratio * clampN(h / 900, .8, 1.5);
    if (F === 'tall') { U.uMaskDir.value.set(0, 1); U.uMask.value.set(.0, .4, .56); U.uFoot.value = 0; } else { U.uMaskDir.value.set(1, 0); U.uMask.value.set(.13, .36, .58); U.uFoot.value = 1; }
    S.dirty = true;
  }
  const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

  const smoothN = (a, b, v) => { const t = clampN((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const waterTime = p => (p < .52 ? lerp(-1, 0, clampN((p - .18) / .34, 0, 1)) : lerp(0, 1, clampN((p - .52) / .3, 0, 1)));
  const tankTime = p => lerp(-.95, 2.6, clampN((p - .02) / .56, 0, 1));

  function drawFx(a, b, t, pa, pb) {
    const seen = [];
    for (const [name, clock] of [['water', waterTime], ['tank', tankTime]]) {
      const f = FX[name]; if (!f) continue;
      const w = a === name && b === name ? 1 : a === name ? 1 - clampN(t * 4, 0, 1) : b === name ? clampN((t - .8) / .2, 0, 1) : 0, p = a === name ? pa : pb;
      f.u.uA.value = w * S.alpha; f.objs.forEach(o => { o.visible = f.u.uA.value > .005 || f.warm; }); f.warm = false;
      if (!w) continue;
      f.u.uM.value.copy(a === name ? U.uMA.value : U.uMB.value); f.u.uTime.value = clock(p); f.u.uG.value = name === 'tank' ? clampN((p - .6) / .24, 0, 1) : 0;
      f.u.uMaskX.value.set(...(F === 'tall' ? [-.1, .02] : [.42, .5]));
      for (const l of f.labels) {
        const v = new THREE.Vector3(...l.at).applyMatrix4(f.u.uM.value).applyMatrix4(cam.projectionMatrix), T = f.u.uTime.value;
        seen.push({ id: l.id, x: (v.x * .5 + .5) * canvas.clientWidth, y: (.5 - v.y * .5) * canvas.clientHeight, on: w * smoothN(l.t, l.t + .12, T) * (l.off ? 1 - smoothN(l.off, l.off + .3, T) : 1) });
      }
    }
    onLabels?.(seen);
  }

  function frame(now) {
    const dt = Math.min(.05, (now - S.last) / 1000 || .016); const gap = now - S.last; S.last = now;
    if (document.hidden || !clouds.lidar || !S.stops.length) return;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 8.5);
    const ds = S.ts - S.s; let dp = 0;
    S.s = Math.abs(ds) < 1e-4 ? S.ts : S.s + ds * k; S.tp.forEach((v, n) => { const d = v - (S.p[n] ?? v); if (Math.abs(d) < 1e-4) S.p[n] = v; else { S.p[n] += d * k; dp = 1; } });

    const i = clampN(Math.floor(S.s), 0, S.stops.length - 1), j = Math.min(i + 1, S.stops.length - 1), A = S.stops[i], B = S.stops[j];
    let t = S.s - i, a = A.scene, b = B.scene, want = lerp(A.alpha, B.alpha, t);
    if (!clouds[a]) { a = clouds[b] ? b : 'lidar'; want *= clouds[b] ? t : 0; } if (!clouds[b]) { b = a; want *= 1 - t; }
    if (reduced && a !== b) { want *= Math.abs(2 * t - 1); t = t < .5 ? 0 : 1; }
    const da = want - S.alpha; S.alpha = Math.abs(da) < .002 ? want : S.alpha + da * (reduced ? 1 : 1 - Math.exp(-dt * 7));
    const sweeping = U.uSweep.value.x < 1;
    if (sweeping) { S.sweepT += dt / 1.9; const x = clampN(S.sweepT, 0, 1); U.uSweep.value.x = x >= 1 ? 1 : x * (1.35 - .35 * x); }
    const moving = ds || dp || da || sweeping;
    if (!moving && !S.dirty) return;
    S.dirty = false;

    bind(a, b);
    const va = VIEWS[a][F], vb = VIEWS[b][F], e = t * t * (3 - 2 * t), still = { robot: .92, femur: .5, water: .62, tank: 1 }, at = (n, q) => (reduced ? still[n] ?? 0 : S.p[q] ?? 0), pa = at(a, i), pb = at(b, j), p = a === 'femur' ? pa : pb;
    U.uMA.value.fromArray(matrix(a, F, pa)); U.uMB.value.fromArray(matrix(b, F, pb));
    U.uT.value = a === b ? 0 : t; U.uAlpha.value = S.alpha; U.uPxA_B.value.set(va.px, vb.px);
    if (va.mask && vb.mask) U.uMask.value.set(0, lerp(va.mask[0], vb.mask[0], e), lerp(va.mask[1], vb.mask[1], e));
    const y = sliceY(p), on = clampN((p - .09) / .05, 0, 1) * (1 - clampN((p - .84) / .05, 0, 1));
    for (const [u, n, q] of [[U.uSliceA, a, pa], [U.uSliceB, b, pb]]) {
      if (n === 'femur') u.value.set(on, y, .16, .2);
      else if (n === 'lidar') u.value.set(-3, 0, 0, 0);
      else if (n === 'robot') u.value.set(-4, smoothN(.08, .8, q), lerp(.45, -.35, smoothN(.1, .9, q)), 0);
      else if (n === 'water') u.value.set(-2, smoothN(.1, .38, q), smoothN(.5, .54, q), 0);
      else u.value.set(-1, tankTime(q) / 2.35, smoothN(.58, .75, q), 0);
    }
    cam.fov = lerp(va.fov, vb.fov, e); cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -lerp(va.shift[0], vb.shift[0], e); cam.projectionMatrix.elements[9] = -lerp(va.shift[1], vb.shift[1], e);

    mask.visible = a === 'robot' || b === 'robot';
    drawFx(a, b, t, pa, pb);

    const fw = a === b ? (a === 'femur' ? 1 : 0) : a === 'femur' ? 1 - clampN(t * 5, 0, 1) : b === 'femur' ? clampN((t - .85) / .15, 0, 1) : 0;
    P.uA.value = on * fw * S.alpha; plane.visible = !!P.uVol.value && (P.uA.value > .01 || S.warm); S.warm = false;
    P.uM.value.copy(a === 'femur' ? U.uMA.value : U.uMB.value); P.uY.value = y; P.uBox.value.x = winX(y); P.uH.value = (y - VOL.y0) / (VOL.y1 - VOL.y0);
    canvas.dispatchEvent(new CustomEvent('slice', { detail: { h: P.uH.value, on: P.uA.value } }));
    renderer.render(scene, cam);

    /* shed resolution, then points, if the machine cannot keep up */
    if (moving && gap > 26 && gap < 200) { if (++S.slow > 45) { S.slow = 0; if (S.ratio > 1) { S.ratio = Math.max(1, S.ratio * .75); size(); } else U.uKeep.value = Math.max(.45, U.uKeep.value - .2); } } else if (S.slow > 0) S.slow -= .25;
  }

  function receive(name, c) {
    if (name === 'volume') {
      const tex = new THREE.Data3DTexture(c.data, c.w, c.w, c.h);
      tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
      P.uVol.value = tex; S.warm = true; onVolume?.(c);   // draw the plane once, invisibly, so its shader compiles now
    } else {
      if (c.fx) addFx(name, c.fx);
      clouds[name] = { pos: new THREE.BufferAttribute(c.pos, 3), nor: new THREE.BufferAttribute(c.nor, 4, true), dat: new THREE.BufferAttribute(c.dat, 4, true) };
    }
    S.dirty = true; canvas.dataset.ready = (canvas.dataset.ready || '') + name + ' ';
  }
  feed(receive);

  size(); addEventListener('resize', size);
  renderer.setAnimationLoop(frame);
  document.addEventListener('visibilitychange', () => { renderer.setAnimationLoop(document.hidden ? null : frame); S.last = performance.now(); S.dirty = true; });
  canvas.addEventListener('webglcontextrestored', () => { S.dirty = true; });

  return {
    setStops(stops) { S.stops = stops; S.dirty = true; },
    seek(s, p, jump) { S.ts = s; S.tp = p; if (jump) { S.s = s; S.p = p.slice(); S.dirty = true; } },
    settle() { U.uSweep.value.x = 1; S.s = S.ts; S.p = S.tp.slice(); S.dirty = true; },
  };
}
