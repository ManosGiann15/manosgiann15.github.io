/* Homepage: ties scroll position to the scan. Everything here is an enhancement, the page reads without it. */
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('scan');

/* live CT slice, drawn from the same volume the 3D plane samples */
function sliceView(vol) {
  const el = document.getElementById('slice'); if (!el) return;
  const { w, h, data } = vol, ctx = el.getContext('2d'), img = ctx.createImageData(w, w); el.width = el.height = w;
  let last = -1;
  const draw = f => {
    const y = Math.min(h - 1.001, Math.max(0, f * h - .5)); if (Math.abs(y - last) < .02) return; last = y;
    const k = Math.floor(y), t = y - k, a = k * w * w, b = a + w * w;
    for (let i = 0; i < w * w; i++) { const v = Math.pow((data[a + i] * (1 - t) + data[b + i] * t) / 255, 1.1) * 255; img.data[i * 4] = v * .96; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v * .99; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
  };
  canvas.addEventListener('slice', e => { if (e.detail.on > .01) draw(e.detail.h); el.parentElement.classList.toggle('on', e.detail.on > .3); });
}

/* Phones get 20k points and the stacked layout, everything else 60k. */
const form = () => (innerWidth < 761 || innerWidth / innerHeight < .85 ? 'tall' : 'wide');
const points = form() === 'tall' || Math.min(innerWidth, innerHeight) < 500 ? 20000 : 60000;

/* Geometry is generated in a worker, started before three.js has even downloaded. */
function startFeed() {
  const job = { n: points, aspect: innerWidth / innerHeight, form: form() }, queue = [];
  let sink = (...m) => queue.push(m);
  const inline = part => import('./scan/build.js').then(m => m.build({ ...job, part }, (...x) => sink(...x)));
  const early = window.__scanWorkers; // started by the inline script in <head>
  for (const part of [0, 1]) try {
    const w = early?.[part] || new Worker(new URL('./scan/worker.js', import.meta.url), { type: 'module' }), last = ['robot', 'volume'][part];
    let any = false;
    w.onmessage = e => { any = true; sink(e.data.name, e.data.c); if (e.data.name === last) w.terminate(); };
    w.onerror = () => { w.terminate(); if (!any) inline(part); };
    if (early) { w.queue.splice(0).forEach(m => w.onmessage(m)); if (w.failed) w.onerror(); } else w.postMessage({ ...job, part });
  } catch { inline(part); }
  return fn => { sink = fn; queue.splice(0).forEach(m => fn(...m)); };
}

/* names for the things in the figure, pinned to their 3D positions */
const tags = {}; document.querySelectorAll('[data-tag]').forEach(el => { tags[el.dataset.tag] = el; });
function placeLabels(list) {
  for (const id in tags) {
    const l = list.find(v => v.id === id), el = tags[id], on = l ? l.on : 0;
    el.style.opacity = on.toFixed(2); if (on > 0) el.style.transform = `translate(${Math.min(l.x, innerWidth - el.offsetWidth - 20).toFixed(1)}px, ${l.y.toFixed(1)}px)`;
  }
}

/* On phones the longer details follow the pinned figure instead of covering it. */
const details = [...document.querySelectorAll('.stage .detail')].map(el => ({ el, home: el.parentElement, section: el.closest('section') }));
function placeDetail() { for (const d of details) form() === 'tall' ? d.section.after(d.el) : d.home.append(d.el); }
placeDetail(); addEventListener('resize', placeDetail);

/* Silent demo videos download and play only while they are on screen, so they never compete with the page itself. */
const seen = new IntersectionObserver(list => list.forEach(({ target: v, isIntersecting }) => { isIntersecting ? v.play().catch(() => {}) : v.pause(); }), { rootMargin: '10%' });
document.querySelectorAll('video[data-autoplay]').forEach(v => { if (reduced) v.controls = true; else seen.observe(v); });

async function start() {
  const feed = startFeed();
  let scan;
  try {
    const { createScan } = await import('./scan/scan.js');
    scan = createScan(canvas, { reduced, form, points, feed, onVolume: sliceView, onLabels: placeLabels });
  } catch (err) { document.documentElement.classList.add('no-scan'); window.__scanWorkers?.forEach(w => w.terminate()); return; }

  const secs = [...document.querySelectorAll('[data-scene]')];
  let tops = [], heights = [], spans = [];
  const measure = () => {
    let prev = 'lidar';
    scan.setStops(secs.map(s => { const quiet = s.dataset.scene === 'quiet'; if (!quiet) prev = s.dataset.scene; return { scene: prev, alpha: quiet ? .03 : 1 }; }));
    tops = secs.map(s => s.getBoundingClientRect().top + scrollY); heights = secs.map(s => s.offsetHeight);
    spans = form() === 'tall' ? details.map(d => { const b = d.el.getBoundingClientRect(), next = secs[secs.indexOf(d.section) + 1]; return [b.top + scrollY, b.bottom + scrollY, next?.dataset.scene === 'quiet']; }) : [];
  };
  const clamp = v => Math.min(1, Math.max(0, v));
  const seek = jump => {
    const y = scrollY, vh = innerHeight; let s = 0;
    /* scene i hands over to i + 1 while the boundary between them crosses the screen */
    for (let i = 1; i < tops.length; i++) s += clamp((y + vh * .92 - tops[i]) / (vh * .84));
    /* quiet sections keep the previous scene in its finished pose */
    const p = secs.map((el, i) => (el.dataset.scene === 'quiet' ? 1 : clamp((y - tops[i]) / Math.max(1, heights[i] - vh))));
    scan.seek(s, p, jump === true);
    /* phones: the figure steps back while the details scroll over it */
    let dim = 0; for (const [a, b, quiet] of spans) dim = Math.max(dim, clamp((y + vh - a) / (vh * .22)) - clamp(((quiet ? y : y + vh * .92) - b) / (vh * .5)));
    canvas.style.opacity = (1 - .92 * dim).toFixed(3);
  };
  measure(); seek(true);
  addEventListener('scroll', seek, { passive: true });
  new ResizeObserver(() => { measure(); seek(true); }).observe(document.body);
  window.__scan = scan;
}
start();
