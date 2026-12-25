import { build } from './build.js';
self.onmessage = e => build(e.data, (name, c) => self.postMessage({ name, c }, c.data ? [c.data.buffer] : [c.pos.buffer, c.nor.buffer, c.dat.buffer]));
