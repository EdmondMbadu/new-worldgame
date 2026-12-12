import * as T from 'three';
import { ARRIVAL, ease } from './arrival';
import { batch, box, cylinder, material, mesh } from './art';
import { createStaff } from './staff';

import { PITCH, roofTop, rackZ } from './roof-layout';

/** In the time-lapse cut the outer banks are ready. The last module
 * descends between the installers, seats on the rails, then is secured. */
export function installPose(t: number, still = false) {
  const time = still ? ARRIVAL.firstLight : t;
  const lower = ease(ARRIVAL.panels + 0.25, ARRIVAL.panels + 2.85, time);
  const lock = ease(ARRIVAL.panels + 2.8, ARRIVAL.firstLight - 0.46, time);
  return { lift: (1 - lower) * 0.91, pitch: PITCH + (1 - lower) * 0.32, lower, lock };
}

function hardHat(color: string) {
  const hat = new T.Group();
  const shell = material(color, 0.42);
  const crown = mesh(new T.SphereGeometry(0.141, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), shell, hat);
  crown.scale.set(1, 0.84, 1.16);
  cylinder(hat, shell, 0, 0, 0.027, 0.154, 0.158, 0.023, 22).scale.z = 1.2;
  box(hat, shell, 0, 0.115, 0, 0.047, 0.024, 0.16, 0.01);
  cylinder(hat, material('#293b42'), 0, 0.022, 0, 0.141, 0.143, 0.024, 20).scale.z = 1.15;
  return batch(hat);
}

export function createInstallation(root: T.Group, panels: T.Group, large: boolean) {
  const rig = new T.Group(),
    fixed = new T.Group();
  root.add(rig);
  rig.visible = false;
  const metal = material('#9aadb2', 0.42, 0.5),
    rubber = material('#273136', 0.78);
  const half = large ? 6.14 : 4.15;
  for (const centre of [-0.5, rackZ]) {
    for (const z of [centre - 0.49, centre + 0.49]) {
      box(fixed, metal, 0, roofTop(z) + 0.133, z, 2 * half, 0.08, 0.09).rotation.x = PITCH;
      for (let i = -Math.floor(half); i <= Math.floor(half); i += 2)
        box(fixed, rubber, i, roofTop(z) + 0.044, z, 0.14, 0.13, 0.15).rotation.x = PITCH;
    }
  }
  // Ridge cap, seams in the roofing and conduit down the side of the building.
  const width = large ? 18 : 13;
  box(fixed, metal, 0, 5.52, -1.5, width + 1.6, 0.1, 0.21);
  for (let x = -width / 2; x < width / 2 + 0.6; x += 0.44)
    box(fixed, metal, x, roofTop(0.25), 0.25, 0.024, 0.023, 4.06).rotation.x = PITCH;
  box(fixed, rubber, width * 0.47, 3.9, 1.86, 0.055, 1.53, 0.055);
  rig.add(batch(fixed));
  const module = panels.children[large ? 7 : 4];
  const rest = module.position.clone();
  const helpers = [-1, 1].map((sign, i) => {
    const worker = createStaff(i ? '#f48b37' : '#ffc253', i ? '#673e2e' : '#875740', i ? 0.97 : 1.02, {
      LightBlue: '#264052',
      Red_Dark: '#211f1e',
      White: '#695238',
    },i ? 'crew' : 'crop');
    if (!worker) return null;
    const helmet = hardHat(i ? '#ffd151' : '#d2e2e5');
    rig.add(worker.group, helmet);
    const group = worker.group;
    group.position.set(1.398 * sign, roofTop(rackZ) + 0.035, rackZ);
    group.rotation.set(PITCH, (-sign * Math.PI) / 2, 0, 'XYZ');
    const rotation = new T.Quaternion();
    const head = new T.Vector3(),
      forward = new T.Vector3(),
      up = new T.Vector3();
    const left = new T.Vector3(),
      right = new T.Vector3(),
      gaze = new T.Vector3();
    return {
      worker,
      helmet,
      update(dt: number, lower: number, lock: number) {
        worker.animate('idle', dt);
        worker.sit(0.06 + 0.89 * lower, 0.22);
        worker.lean(0.18 + 0.76 * lower);
        // Both hands stay registered to the moving frame. After it touches
        // down one hand travels along the rail to the near clamp.
        const grip = (v: T.Vector3, end: number) =>
          module.localToWorld(v.set(sign * (0.92 + 0.035 * lock), 0.06, end * sign * (0.24 + 0.22 * lock)));
        grip(left, 1);
        grip(right, -1);
        worker.look(gaze.copy(left).lerp(right, 0.5 + 0.32 * lock), 0.65);
        worker.hold(left, right);
        if (worker.headFrame(head, forward, up)) {
          // The head frame is in world space but the helmet shares the roof parent.
          rig.worldToLocal(helmet.position.copy(head).addScaledVector(up, 0.145).addScaledVector(forward, 0.014));
          up.applyQuaternion(rig.getWorldQuaternion(rotation).invert());
          helmet.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, up);
          helmet.rotateY((-sign * Math.PI) / 2);
        }
      },
    };
  });
  const clamps = [-1, 1].map((sign) => {
    const clamp = new T.Group();
    box(clamp, metal, 0, 0, 0, 0.12, 0.042, 0.116, 0.008);
    cylinder(clamp, rubber, 0, 0.028, 0, 0.026, 0.026, 0.024, 6);
    rig.add(clamp);
    clamp.rotation.x = PITCH;
    clamp.position.set(sign * 0.936, 0, rackZ + sign * 0.47);
    return clamp;
  });
  return {
    update(t: number, dt: number, still: boolean) {
      rig.visible = panels.visible = t >= ARRIVAL.panels;
      if (!rig.visible) return;
      const working = !still && t < ARRIVAL.firstLight;
      const pose = installPose(t, still || !helpers.every(Boolean));
      module.position.copy(rest);
      module.position.y += pose.lift;
      module.rotation.x = pose.pitch;
      for (const clamp of clamps) {
        clamp.visible = pose.lower >= 0.99;
        clamp.position.y = roofTop(clamp.position.z) + 0.29 + (1 - pose.lock) * 0.06;
      }
      for (const helper of helpers) {
        if (!helper) continue;
        helper.worker.group.visible = helper.helmet.visible = working;
        if (working) helper.update(dt, pose.lower, pose.lock);
      }
    },
    dispose() {
      helpers.forEach((h) => h?.worker.dispose());
    },
  };
}
