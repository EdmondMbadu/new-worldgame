import { clamp } from '../missions';
import { emptyRaceInput, type RaceEngine, type RaceInput } from './race-engine';

/** Drives the player's own truck through the ordinary controls: used by tests and demo laps. */
export function pilot(e: RaceEngine, nerve = 1): RaceInput {
  const input = emptyRaceInput(), v = Math.max(0, e.speed), path = e.path, look = 6 + v * 0.36, d = e.d + look;
  const aim = path.pose(d, path.read('line', d) * 0.85), want = Math.atan2(aim.x - e.position.x, aim.z - e.position.z) - e.heading, turn = Math.atan2(Math.sin(want), Math.cos(want));
  input.steer = clamp(-turn * 3.6, -1, 1);
  const pace = Math.min(path.read('pace', e.d + v * 0.25), path.read('pace', e.d + v * 0.55) + 2) * nerve;
  input.throttle = v < pace + 1 ? 1 : 0; input.brake = v > pace + 3 ? 0.8 : 0;
  input.boost = path.read('pace', e.d + 60) > 36 && e.boost > 0.3 && Math.abs(turn) < 0.1;
  if (e.stage === 'grid') input.throttle = e.clock > -0.4 ? 1 : 0;
  return input;
}
