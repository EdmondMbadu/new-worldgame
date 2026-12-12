import { Vector3 } from 'three';

export const PITCH = 0.27;
export const roofTop = (z: number) => 4.93 + 0.068 - (z - 0.25) * Math.tan(PITCH);
export const rackZ = 1.05;

export function modulePosition(index: number, large: boolean) {
  const columns = large ? 5 : 3;
  const col = (index % columns) - (columns - 1) / 2;
  const z = index < columns ? -0.5 : rackZ;
  // Leave two access paths alongside the centre pair for installers.
  return new Vector3(col * 1.99 + Math.sign(col) * 1.06, roofTop(z) + 0.215, z);
}
