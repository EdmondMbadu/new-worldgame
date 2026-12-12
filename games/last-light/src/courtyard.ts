import * as T from 'three';
import { batch, box, cylinder, material, materials, mesh, textures } from './art';
import { random } from './missions';

// One soft falloff map for the pools of light and the contact shadows.
// Neither requires another shadow camera or dynamic light on the drive.
function falloff() {
  const size = 64,
    data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const d = Math.hypot((i % size) - 31.5, Math.floor(i / size) - 31.5) / 32;
    data.set([255, 255, 255, 255 * Math.pow(Math.max(0, 1 - d * d), 3)], i * 4);
  }
  const map = new T.DataTexture(data, size, size);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  textures.add(map);
  return map;
}

export function courtyard(width: number, chapter: number) {
  const root = new T.Group(),
    fixed = new T.Group(),
    lamps = new T.Group();
  const rand = random(618 + chapter);
  const clay = material('#ac5333'),
    lip = material('#da8751');
  const soil = material('#392b25'),
    stem = material('#4e773d'),
    tip = material('#9cb753');
  const petals = material(['#ef6651', '#f8ad38', '#cc5484', '#f27844', '#e6605e'][chapter]);
  const iron = material('#253942', 0.54, 0.31),
    cap = material('#738484', 0.41, 0.52);
  const bulb = material('#fff0ce');
  bulb.emissive.set('#ffc57d');
  const map = falloff();
  const pool = new T.MeshBasicMaterial({
    color: '#ffa050',
    transparent: true,
    map,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const shadow = new T.MeshBasicMaterial({
    color: '#160c0a',
    transparent: true,
    map,
    depthWrite: false,
    opacity: 0.63,
  });
  materials.add(pool);
  materials.add(shadow);
  function spot(parent: T.Group, mat: T.Material, x: number, y: number, z: number, w: number, h: number) {
    const plane = mesh(new T.PlaneGeometry(w, h), mat, parent, x, y, z);
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = plane.castShadow = false;
    return plane;
  }
  // Folded spear leaves, in whorls with individual pitch and length.
  function plant(x: number, z: number, size: number) {
    cylinder(fixed, clay, x, 0.29, z, size * 0.32, size * 0.225, 0.52, 12);
    cylinder(fixed, lip, x, 0.53, z, size * 0.34, size * 0.34, 0.085, 12);
    cylinder(fixed, soil, x, 0.575, z, size * 0.305, size * 0.305, 0.02, 12);
    for (let k = 0; k < 16; k++) {
      const a = k * 2.399,
        l = (0.5 + rand() * 0.52) * size,
        spread = 0.8 - k * 0.042;
      const geom = new T.PlaneGeometry(1, 1, 2, 5);
      const p = geom.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const t = p.getY(j) + 0.5;
        p.setXYZ(
          j,
          p.getX(j) * 0.21 * size * Math.sin(Math.PI * t),
          t * l * (1.54 - spread) - t * t * spread * 0.7 + (j % 3 === 1 ? 0.028 : 0),
          t * spread * size,
        );
      }
      geom.computeVertexNormals();
      mesh(geom, k % 3 ? stem : tip, fixed, x, 0.57, z).rotation.y = a;
      if (k % 5 === 0) {
        const h = (0.67 + rand() * 0.37) * size,
          dx = x + 0.13 * Math.cos(a),
          dz = z + 0.13 * Math.sin(a);
        cylinder(fixed, stem, dx, 0.56 + h / 2, dz, 0.009, 0.012, h, 4);
        mesh(new T.IcosahedronGeometry(0.065), petals, fixed, dx, 0.57 + h, dz).scale.y = 1.55;
      }
    }
  }
  stem.side = tip.side = T.DoubleSide;
  for (const side of [-1, 1]) {
    plant(side * 3.66, 4.87, 0.9);
    plant(side * (width * 0.5 + 2.13), 5.18, 1.33);
    plant(side * (width * 0.5 + 2.95), 5.72, 0.84);
    for (let j = 0; j < 3; j++) {
      const x = side * (width * 0.5 + 2.42 + j * 0.53),
        z = 6.95 + j * 3.9;
      cylinder(fixed, iron, x, 0.41, z, 0.073, 0.092, 0.84, 8);
      cylinder(fixed, cap, x, 0.115, z, 0.155, 0.17, 0.15, 8);
      cylinder(fixed, bulb, x, 0.9, z, 0.102, 0.102, 0.19, 12);
      cylinder(fixed, iron, x, 1.03, z, 0.08, 0.18, 0.085, 12);
      box(fixed, cap, x, 1.095, z, 0.32, 0.048, 0.32).rotation.x = 0.13;
      spot(lamps, pool, x, 0.079, z, 4.6, 4.6);
    }
  }
  root.add(batch(fixed), batch(lamps));
  lamps.children.forEach((c) => {
    c.castShadow = c.receiveShadow = false;
  });
  const contacts = Array.from({ length: 8 }, (_, i) =>
    spot(root, shadow, 0, 0, 0, i === 7 ? 2.1 : 1.22, i === 7 ? 1.55 : 0.77),
  );
  // Anchor the stationary truck to the courtyard even after the sun sets.
  contacts.push(spot(root, shadow, 0, 0, 0, 3.7, 6.9));
  return {
    root,
    illuminate(power: number) {
      pool.opacity = 0.31 * power;
      bulb.emissiveIntensity = 0.08 + 2.5 * power;
      lamps.visible = power > 0;
    },
    ground(index: number, world: T.Vector3, y: number, visible = true) {
      const s = contacts[index];
      s.visible = visible;
      if (!visible) return;
      root.worldToLocal(s.position.copy(world));
      s.position.y = y;
    },
  };
}
