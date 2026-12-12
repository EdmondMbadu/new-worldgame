import { createMap } from './map.js';
import { w, h, net, folds, sets } from '../data/geo/map.json';
import land from '../data/geo/dots-s.land.bin';
import xy from '../data/geo/dots-s.xy.bin';

export const groups = __LANDING_GROUPS__;

// A self-contained preview. The full explorer owns search, pan and zoom.
export function mount(canvas, onUnfolded) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const map = createMap(canvas, {
    transparent: true,
    reducedMotion: motion.matches,
    onView: () => onUnfolded(map.mode === 'map'),
  });
  map.setGeo({ w, h, net, folds });
  map.setLand(land.buffer, sets.s);
  map.setXY(xy.buffer, sets.s);

  const layout = () => {
    map.resize();
    map.setStage({ x: 0, y: 0, w: canvas.clientWidth, h: canvas.clientHeight }, false);
  };
  layout();
  const observer = new ResizeObserver(layout);
  observer.observe(canvas);
  let timer;
  function replay() {
    clearTimeout(timer);
    if (motion.matches) return map.showMap();
    onUnfolded(false);
    map.showGlobe();
    timer = setTimeout(() => map.unfold(), 1350);
  }
  replay();
  function finish() {
    clearTimeout(timer);
    map.showMap();
  }
  motion.addEventListener('change', finish);
  return {
    replay,
    finish,
    destroy() {
      clearTimeout(timer);
      observer.disconnect();
      motion.removeEventListener('change', finish);
      map.stop();
    },
  };
}
