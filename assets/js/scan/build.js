/* Turns each scene into a point cloud. Runs in a worker, or on the main thread as a fallback. */
import { orderByView } from './sdf.js';
import { layCones, scanTrack } from './lidar.js';
import { robotCloud } from './robot.js';
import { waterCloud, waterFx, tankCloud } from './annie.js';
import { femurCloud, femurVolume } from './femur.js';
import { VIEWS, TRACK, matrix } from './views.js';

/* part 0 is what the visitor sees first, part 1 the rest, so two workers can share the job */
export function build({ n, aspect, form, part }, emit) {
  if (part !== 1) first(n, aspect, form, emit);
  if (part !== 0) rest(n, form, emit);
}

function first(n, aspect, form, emit) {
  const m = matrix('lidar', form), v = VIEWS.lidar[form], f = Math.tan(v.fov * Math.PI / 360);
  const inView = (x, y, z) => {
    const w = -(m[2] * x + m[6] * y + m[10] * z + m[14]); if (w < .6) return false;
    const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / (w * f * aspect) + v.shift[0], t = (m[1] * x + m[5] * y + m[9] * z + m[13]) / (w * f) + v.shift[1];
    return u > -1.12 && u < 1.12 && t > -1.15 && t < 1.3;
  };
  /* no cones where the text column sits */
  const cones = layCones(TRACK.path, TRACK.half, TRACK.gap).filter(c => {
    const w = -(m[2] * c.x + m[10] * c.z + m[14]);
    return form === 'tall' || w < .6 || (m[0] * c.x + m[8] * c.z + m[12]) / (w * f * aspect) + v.shift[0] > .02;
  });
  emit('lidar', orderByView(scanTrack({ n, cones, carAt: TRACK.car, inView }), m));
  emit('robot', orderByView(robotCloud(n), matrix('robot', form, .35)));
}

function rest(n, form, emit) {
  emit('water', { ...orderByView(waterCloud(n), matrix('water', form, .3)), fx: waterFx() });
  const tank = tankCloud(n);
  emit('tank', { ...orderByView(tank.cloud, matrix('tank', form, .4)), fx: tank.fx });
  emit('femur', orderByView(femurCloud(n), matrix('femur', form, .3)));
  emit('volume', femurVolume(form === 'wide' ? 144 : 96, form === 'wide' ? 112 : 80));
}
