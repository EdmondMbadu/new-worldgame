import { Vector3 } from 'three';
import { smooth, type Mission } from './missions';
import { routePoint, worldHeight } from './routes';
import { OPENING_BEATS, OPENING_DURATION } from './opening-story';

// Distances are metres from the landmark in world space. The road below
// the lens comes from this run's route, including its seed and switchbacks.
export function vistaStation(m: Mission) {
  switch (m.id) {
    case 0: return m.sections.find(s => s.kind === 'market')!.z;
    case 1: return m.sections.find(s => s.kind === 'lorry')!.z;
    case 2: return (m.bridge![0] + m.bridge![1]) / 2;
    case 3: return m.ridges[0];
    default: return m.sections.find(s => s.kind === 'landslide')!.z;
  }
}

export function frameVista(m: Mission, seconds: number, eye: Vector3, aim: Vector3) {
  const station = vistaStation(m);
  const u = smooth(OPENING_BEATS.road - .6, OPENING_BEATS.kit + .6, seconds);
  const focus = routePoint(m, station);
  aim.set(focus.x, focus.y + 1.4, focus.z);
  switch (m.id) {
    case 0: // Descend along the market road between the pennants.
    case 1: // Track the forest floor under the canopy, towards the stranded lorry.
    case 4: { // Rise above the rockfall to see the scale of the slide.
      const [back, up] = m.id === 0 ? [36 - u * 20, 12 - 8 * u] :
        m.id === 1 ? [26 - 15 * u, 3.2 + u] : [17 + u * 11, 4 + u * 17];
      const road = routePoint(m, station - back);
      eye.set(road.x, road.y + up, road.z);
      break;
    }
    case 2: // Cross the water on a diagonal so the entire span reads.
      eye.set(focus.x - 46 + 14 * u, focus.y + 30 - 12 * u, focus.z - 19 - 15 * u);
      break;
    default: { // An overhead sweep follows the hairpin round the ridge.
      const a = .45 + u * .85;
      eye.set(focus.x - Math.sin(a) * 9, focus.y + 84 - 19 * u, focus.z - Math.cos(a) * 9);
    }
  }
  eye.y = Math.max(eye.y, worldHeight(m, eye.x, eye.z) + 2);
}

/** The lens starts on the strapped load and pulls out to the real chase position. */
export function frameTruck(chapter: number, seconds: number, portrait: boolean, truck: Vector3,
  forward: Vector3, eye: Vector3, aim: Vector3) {
  const handoff = smooth(OPENING_BEATS.turn - .5, OPENING_DURATION, seconds);
  const pan = smooth(OPENING_BEATS.kit - 1, OPENING_BEATS.turn + 1, seconds);
  const side = (chapter % 2 ? -1 : 1) * (portrait ? 1 : 1.65) * (1 - pan * 1.6) * (1 - handoff);
  const back = 4.1 + pan * 1.1;
  eye.copy(truck).addScaledVector(forward, -back - ((portrait ? 9.6 : 8.1) - back) * handoff);
  eye.x += forward.z * side;
  eye.z -= forward.x * side;
  const up = 2.35 + pan * .75;
  eye.y += up + ((portrait ? 4.3 : 2.8) - up) * handoff;
  aim.copy(truck).addScaledVector(forward, -1.5 + 11.5 * handoff);
  aim.y += 1.18 - .48 * handoff;
}
