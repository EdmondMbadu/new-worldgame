import * as T from 'three';

export type Portrait = 'bun' | 'crop' | 'coils' | 'wrap' | 'silver' | 'braids' | 'crew';

/**
 * Sculpt in millimetres about the staff rig's head joint. One indexed surface
 * per actor includes hair, features and both eyelids. A single morph target
 * closes the eyes, so blinking doesn't swap materials or require a new draw.
 */
export function portraitGeometry(tone: string, style: Portrait) {
  const points: number[] = [],
    shut: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    smile: number[] = [];
  const skin = new T.Color(tone).multiplyScalar(1.35);
  const hair = new T.Color(style === 'silver' ? '#625956' : '#231b1c');
  const brow = new T.Color('#291c1a');
  const lip = skin.clone().lerp(new T.Color('#9e4c49'), 0.5);
  const gold = new T.Color('#efb660');
  const eyeY = 91;
  const tau = 2 * Math.PI;
  const { sin, cos, abs, exp } = Math;
  const dim = (c: T.Color, v: number) => c.clone().multiplyScalar(v);
  function vertex(x: number, y: number, z: number, c: T.Color, close = 0) {
    points.push(x, y, z);
    shut.push(0, close, 0);
    smile.push(0, 0, 0);
    colors.push(c.r, c.g, c.b);
  }
  // Regular grid. Winding is reversed on mirrored patches.
  function patch(cols: number, rows: number, fn: (u: number, v: number) => void, reverse = false) {
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const a = points.length / 3;
        fn(i / cols, j / rows);
        if (i < cols && j < rows) {
          const b = a + 1,
            d = a + cols + 1,
            c = d + 1;
          if (reverse) indices.push(a, d, b, b, d, c);
          else indices.push(a, b, d, b, c, d);
        }
      }
  }
  function oval(x: number, y: number, z: number, w: number, h: number, d: number, c: T.Color, n = 10) {
    patch(n, Math.max(4, n / 2), (u, v) => {
      const a = u * tau,
        b = (v - 0.5) * Math.PI;
      vertex(x + w * sin(a) * cos(b), y + h * sin(b), z + d * cos(a) * cos(b), dim(c, 0.86 + 0.2 * v));
    });
  }
  // Jaw, cheek, temple and cranium profiles, from the chin up.
  const profile = [
    [-20, 5, 76, 84],
    [-17, 30, 38, 99],
    [-8, 49, 5, 106],
    [6, 63, -18, 109],
    [24, 74, -48, 111],
    [45, 83, -71, 110],
    [65, 90, -85, 110],
    [78, 92, -90, 108],
    [91, 93, -93, 106],
    [108, 94, -95, 111],
    [125, 95, -94, 110],
    [146, 94, -89, 106],
    [168, 89, -82, 99],
    [193, 76, -69, 85],
    [212, 54, -50, 63],
    [225, 30, -29, 40],
    [230, 1, 7, 9],
  ];
  const wide = style === 'crop' || style === 'silver' || style === 'crew';
  const ratio = wide ? 1.045 : 1;
  patch(48, profile.length - 1, (u, v) => {
    const [y, r, back, front] = profile[Math.round(v * (profile.length - 1))];
    const a = (u - 0.5) * tau,
      x = sin(a) * r * ratio;
    const face = Math.max(0, cos(a));
    const cheek = exp(-(((abs(x) - 48) / 26) ** 2 + ((y - 66) / 20) ** 2));
    const socket = exp(-(((abs(x) - 38) / 26) ** 2 + ((y - 92) / 13) ** 2));
    const bridge = exp(-((x / 13) ** 2) - ((y - 77) / 33) ** 2);
    const z = (front + back) / 2 + (cos(a) * (front - back)) / 2 + face * (5 * cheek - 3 * socket + 12 * bridge);
    const c = dim(skin, (0.88 + 0.16 * face - 0.23 * socket + 0.08 * cheek) * (y < 0 ? 0.78 : 1));
    if (y > 140) c.multiplyScalar(0.94);
    vertex(x, y, z, c);
  });
  // Overlap the flexible neck with the lower jaw even in a deep bow.
  oval(0, 4, -1, 49, 54, 48, dim(skin, 0.81), 16);
  // The bridge, alae and a soft shadow underneath the nose.
  oval(0, 66, 117, 12, 18, 12, skin, 14);
  oval(0, 59, 124, 14, 10, 10, dim(skin, 1.06), 14);
  for (const side of [-1, 1]) {
    oval(side * 12, 56, 116, 9, 7, 9, skin);
    oval(side * 10, 53, 123, 4.6, 2.1, 3, dim(skin, 0.23), 8);
    oval(side * 93 * ratio, 76, 0, 13, 25, 12, skin);
    oval(side * 98 * ratio, 77, 8, 6, 15, 6, dim(skin, 0.52));
    if (['wrap', 'bun', 'braids'].includes(style)) oval(side * 97, 55, 7, 4.2, 5, 4, gold, 8);
    // Convex almond-shaped eyes. Iris, limbal ring, pupil and catchlight
    // lie on the same curved surface as the whites, including in profile.
    const eyeZ = (x: number, y: number) =>
      108 - (x * x) / (178 * ratio * ratio) + 7 * (1 - (x - 38) ** 2 / 430) - 0.045 * y * y;
    function eyePoint(x: number, y: number, rise: number, c: T.Color) {
      const baseline = eyeY + 0.085 * (x - 38);
      vertex(x * side, baseline + y, eyeZ(x, y) + rise, c, -y - 2);
    }
    patch(
      18,
      6,
      (u, v) => {
        const x = 38 + (u - 0.5) * 41,
          curve = sin(u * Math.PI);
        eyePoint(x, curve * (v * 19 - 8.5), 0, dim(new T.Color('#fff3dc'), 1.24 - 0.38 * v));
      },
      side < 0,
    );
    function disk(cx: number, cy: number, r: number, c: T.Color, rise: number) {
      patch(18, 3, (u, v) => eyePoint(cx + sin(u * tau) * v * r, cy + cos(u * tau) * v * r, rise, c), side < 0);
    }
    disk(37, 1, 9.1, new T.Color('#211617'), 0.85);
    disk(37, 1, 7.8, new T.Color('#64391f'), 1.38);
    disk(37, 1.3, 5.35, new T.Color('#0c0b10'), 1.85);
    disk(37 - 2.5 * side, 4.35, 2.45, new T.Color('#fffbea').multiplyScalar(2.4), 2.47);
    for (const top of [true, false]) {
      patch(
        18,
        2,
        (u, v) => {
          const x = 38 + (u - 0.5) * 41,
            arch = sin(u * Math.PI);
          const dy = arch * (top ? 10.5 : -8.5),
            y = eyeY + 0.085 * (x - 38) + dy;
          const depth = eyeZ(x, dy);
          const endZ = 111 - (x * x) / (185 * ratio * ratio);
          vertex(
            side * x,
            y + v * (top ? 9 : -8),
            T.MathUtils.lerp(depth + 0.7, endZ, v),
            dim(skin, top ? 0.68 + 0.32 * v : 0.88 + 0.16 * v),
            (-dy - 2) * (1 - v),
          );
        },
        side < 0 === top,
      );
    }
    patch(
      18,
      1,
      (u, v) => {
        const x = 38 + (u - 0.5) * 42,
          y = 10.5 * sin(u * Math.PI);
        vertex(side * x, eyeY + 0.085 * (x - 38) + y + (v - 0.35) * 3.2, eyeZ(x, y) + 2.9, brow, -y - 2);
      },
      side < 0,
    );
    patch(
      14,
      1,
      (u, v) => {
        const x = 14 + 51 * u,
          y = 115 + 6 * sin(Math.PI * u) - 4 * u;
        vertex(x * side, y + v * (wide ? 8 : 6) * (1 - u * 0.68), 115.5 - (x * x) / (183 * ratio * ratio), brow);
      },
      side < 0,
    );
  }
  // Cupid's bow, mouth crease and a fuller lower lip.
  patch(24, 6, (u, v) => {
    const x = (u - 0.5) * 54,
      f = sin(Math.PI * u),
      y = 29 + (1 - f) * 4;
    const dy = v > 0.5 ? (v - 0.5) * f * (12 + 4 * sin(abs(x) * 0.24)) : (v - 0.5) * f * 15;
    vertex(
      x,
      y + dy,
      111 - (x * x) / 144 + f * (4 + 3 * sin(v * Math.PI)),
      dim(lip, v === 0.5 ? 0.25 : v > 0.5 ? 0.74 : 1.06),
    );
    smile[smile.length - 3] = x * 0.08;
    smile[smile.length - 2] = (1 - f) * 5.4;
  });
  // A fitted hairline wrapping down behind the ears.
  const cloth = style === 'wrap';
  const base = cloth ? new T.Color('#ac472c') : hair;
  patch(44, 11, (u, v) => {
    const a = (u - 0.5) * tau;
    const line = 0.75 * cos(a) - 0.17 + 0.06 * cos(5 * a);
    const b = T.MathUtils.lerp(line, Math.PI / 2, v);
    const w = (cloth ? 114 : 104) * ratio;
    vertex(
      w * sin(a) * cos(b),
      114 + (cloth ? 143 : 125) * sin(b),
      4 + (cloth ? 127 : 118) * cos(a) * cos(b),
      dim(base, 0.85 + 0.13 * cos(a * 20) + 0.19 * v),
    );
  });
  if (cloth) {
    for (let j = 0; j < 3; j++)
      patch(44, 3, (u, v) => {
        const a = (u - 0.5) * tau,
          b = 0.33 + 0.16 * j + 0.17 * v + 0.21 * cos(a) + 0.16 * sin(a + j);
        vertex(
          118 * sin(a) * cos(b),
          116 + 142 * sin(b),
          4 + 132 * cos(a) * cos(b),
          v === 1 ? gold : dim(base, 1 + 0.24 * sin(14 * a + j)),
        );
      });
    oval(-52, 233, 44, 55, 33, 42, base, 14);
  } else if (style === 'bun' || style === 'braids') {
    oval(0, 203, -89, 59, 54, 57, hair, 16);
    if (style === 'braids')
      for (let k = 0; k < 12; k++) {
        const a = (tau * k) / 12;
        oval(54 * sin(a), 205, -89 + 49 * cos(a), 9, 41, 10, dim(hair, 1.54), 8);
      }
  } else if (style === 'coils' || style === 'silver') {
    for (let k = 0; k < 55; k++) {
      const a = k * 2.39996,
        b = 0.24 + k * 0.024;
      const r = 17 + 6 * sin(k * 17.5);
      oval(
        97 * sin(a) * cos(b),
        121 + 109 * sin(b) + 32 * cos(a) * cos(b),
        3 + 108 * cos(a) * cos(b),
        r,
        r * 1.17,
        r,
        dim(hair, 0.82 + 0.28 * sin(k * 14)),
        6,
      );
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [
    new T.Float32BufferAttribute(shut, 3),
    new T.Float32BufferAttribute(smile, 3),
  ];
  return geometry;
}

export function fitPortrait(head: T.Object3D, tone: string, style: Portrait) {
  const geometry = portraitGeometry(tone, style);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79, side: T.DoubleSide });
  // Soft bounced light keeps features legible in the unpowered clinic.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .16;',
    );
  };
  const face = new T.Mesh(geometry, material);
  face.name = 'Portrait';
  face.quaternion.copy(head.getWorldQuaternion(new T.Quaternion())).invert();
  face.scale.setScalar(0.001 / head.getWorldScale(new T.Vector3()).y);
  head.add(face);
  const seed = parseInt(tone.slice(1), 16) % 173;
  const period = 3.35 + seed * 0.009;
  let time = seed * 0.017;
  return {
    smile(amount: number) {
      face.morphTargetInfluences![1] = amount;
    },
    update(dt: number) {
      time += dt;
      const x = (time % period) - period + 0.095;
      face.morphTargetInfluences![0] = 1 - T.MathUtils.smoothstep(Math.abs(x), 0.012, 0.092);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
