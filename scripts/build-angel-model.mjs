// Sculpts the angel and writes public/models/angel.glb. Run with `npm run build:angel`.
//
// Each part is a blend of simple volumes (a signed distance field) turned into a mesh.
// Every volume belongs to a bone, which is also how the skin weights are found.
// Units: 1 = 100 story units. She stands on y = 0, faces +z and is 8.2 tall.
import { Document, NodeIO } from '@gltf-transform/core';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- volumes
const ball = (c, r) => (p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r;
const egg = (c, r) => (p) => {
  const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2];
  const a = Math.hypot(x / r[0], y / r[1], z / r[2]);
  const b = Math.hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
  return b < 1e-6 ? -Math.min(...r) : (a * (a - 1)) / b;
};
const bar = (a, b, ra, rb = ra) => {
  const ab = sub(b, a), l2 = dot(ab, ab);
  return (p) => {
    const t = clamp(dot(sub(p, a), ab) / l2);
    return len(sub(p, add(a, ab, t))) - mix(ra, rb, t);
  };
};
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4; };
const smax = (a, b, k) => -smin(-a, -b, k);

// --------------------------------------------------------------- skeleton
const D = [Math.sin(0.61), -Math.cos(0.61), 0]; // Arms hang 35 degrees out from her sides.
const SHOULDER = [0.7, 6.56, -0.03];
const ELBOW = add(SHOULDER, D, 1.42);
const WRIST = add(add(ELBOW, D, 1.16), [0, 0, 0.09]);
const HIP = [0.29, 4.3, 0], KNEE = [0.31, 2.3, 0.04], ANKLE = [0.32, 0.42, -0.06], TOE = [0.35, 0.11, 0.34];
const bones = [
  ['hips', null, [0, 4.55, 0]], ['spine', 'hips', [0, 5.1, 0]], ['chest', 'spine', [0, 5.75, 0]],
  ['neck', 'chest', [0, 6.85, -0.08]], ['head', 'neck', [0, 7.25, -0.04]],
];
const FINGERS = {
  thumb: { base: [0.08, 0.12], dir: [0.74, 0.62], size: [0.2, 0.17, 0.13], r: [0.062, 0.046] },
  index: { base: [0.43, 0.126], dir: [1, 0.1], size: [0.175, 0.115, 0.09], r: [0.044, 0.033] },
  middle: { base: [0.45, 0.041], dir: [1, 0.02], size: [0.195, 0.13, 0.095], r: [0.045, 0.034] },
  ring: { base: [0.435, -0.042], dir: [1, -0.05], size: [0.18, 0.12, 0.09], r: [0.043, 0.032] },
  little: { base: [0.4, -0.12], dir: [1, -0.13], size: [0.135, 0.09, 0.08], r: [0.037, 0.028] },
};
const IN = [D[1], -D[0], 0]; // The palm faces her thigh.
const inHand = (along, across, out = 0) => add(add(add(WRIST, D, along), [0, 0, across]), IN, out);
const fingerPoints = {};
for (const [name, { base, dir, size }] of Object.entries(FINGERS)) {
  const n = Math.hypot(...dir);
  let along = 0;
  fingerPoints[name] = [0, ...size].map((step) => {
    along += step;
    const drop = name === 'thumb' ? 0.05 + along * 0.12 : along * along * 0.12;
    return inHand(base[0] + (dir[0] / n) * along, base[1] + (dir[1] / n) * along, drop);
  });
}
const side = [
  ['shoulder', 'chest', SHOULDER], ['elbow', 'shoulder', ELBOW], ['wrist', 'elbow', WRIST],
  ...Object.keys(FINGERS).flatMap((name) => [0, 1, 2].map((joint) => [
    `${name}${joint + 1}`, joint ? `${name}${joint}` : 'wrist', fingerPoints[name][joint],
  ])),
  ['hip', 'hips', HIP], ['knee', 'hip', KNEE], ['ankle', 'knee', ANKLE], ['toe', 'ankle', TOE],
];
const central = new Set(bones.map(([name]) => name));
for (const s of ['L', 'R']) {
  for (const [name, parent, at] of side) {
    bones.push([name + s, central.has(parent) ? parent : parent + s, s === 'L' ? at : [-at[0], at[1], at[2]]]);
  }
}
const boneIndex = Object.fromEntries(bones.map(([name], index) => [name, index]));

// --------------------------------------------------------------- meshing
/** Turns volumes into a mesh with naive surface nets. */
function sculpt({ parts, cut, min, max, cell, blend = 0.06, paint, ripple }) {
  const near = parts.map(({ d }) => d);
  const field = (p) => {
    let v = 9;
    parts.forEach(({ k, minus }, i) => { v = minus ? smax(v, -near[i](p), k) : v > 8 ? near[i](p) : smin(v, near[i](p), k); });
    if (ripple) v += ripple(p);
    return cut ? cut(p, v) : v;
  };
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const grid = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    grid[at(i, j, k)] = field([min[0] + i * cell, min[1] + j * cell, min[2] + k * cell]);
  }
  const ids = new Int32Array(grid.length).fill(-1);
  const position = [], normal = [], joints = [], weights = [], colour = [], index = [];
  const corner = Array.from({ length: 8 }, (_, c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const gradient = (p) => {
    const e = cell * 0.5;
    const g = [0, 1, 2].map((a) => { const q = [...p], r = [...p]; q[a] += e; r[a] -= e; return field(q) - field(r); });
    const l = len(g) || 1;
    return g.map((v) => v / l);
  };
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const v = corner.map(([a, b, c]) => grid[at(i + a, j + b, k + c)]);
    if (v.every((x) => x > 0) || v.every((x) => x <= 0)) continue;
    let sum = [0, 0, 0], hits = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      const b = a | bit;
      if (b === a || v[a] > 0 === v[b] > 0) continue;
      const t = v[a] / (v[a] - v[b]);
      sum = add(sum, lerp(corner[a], corner[b], t));
      hits++;
    }
    let p = [min[0] + (i + sum[0] / hits) * cell, min[1] + (j + sum[1] / hits) * cell, min[2] + (k + sum[2] / hits) * cell];
    let g = gradient(p);
    p = add(p, g, -clamp(field(p), -cell * 0.5, cell * 0.5)); // Pull onto the true surface.
    g = gradient(p);
    ids[at(i, j, k)] = position.length / 3;
    position.push(...p); normal.push(...g);
    const reach = new Map();
    parts.forEach(({ bone, minus }, q) => {
      if (minus || !bone) return;
      reach.set(bone, Math.min(reach.get(bone) ?? 9, near[q](p)));
    });
    const best = Math.min(...reach.values());
    const top = [...reach].map(([bone, d]) => [boneIndex[bone], Math.exp(-(d - best) / blend)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    while (top.length < 4) top.push([0, 0]);
    const total = top.reduce((s, [, w]) => s + w, 0);
    joints.push(...top.map(([b]) => b)); weights.push(...top.map(([, w]) => w / total));
    colour.push(...(paint ? paint(p, g) : [1, 1, 1]));
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const here = grid[at(i, j, k)] <= 0;
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(([a, b, c], axis) => {
      if (grid[at(i + a, j + b, k + c)] <= 0 === here) return;
      const u = axis === 0 ? [0, 1, 0] : axis === 1 ? [0, 0, 1] : [1, 0, 0];
      const w = axis === 0 ? [0, 0, 1] : axis === 1 ? [1, 0, 0] : [0, 1, 0];
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => ids[at(i - u[0] * s - w[0] * t, j - u[1] * s - w[1] * t, k - u[2] * s - w[2] * t)]);
      if (q.includes(-1)) return;
      if (here) index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    });
  }
  return { position, normal, joints, weights, colour, index };
}
function mirror(mesh) {
  const flip = (list) => list.map((v, i) => (i % 3 === 0 ? -v : v));
  const swap = bones.map(([name]) => boneIndex[/[a-z0-9]L$/.test(name) ? name.slice(0, -1) + 'R' : name]);
  const index = [];
  for (let i = 0; i < mesh.index.length; i += 3) index.push(mesh.index[i], mesh.index[i + 2], mesh.index[i + 1]);
  return { ...mesh, position: flip(mesh.position), normal: flip(mesh.normal), joints: mesh.joints.map((b) => swap[b]), index };
}
function join(...meshes) {
  const out = { position: [], normal: [], joints: [], weights: [], colour: [], index: [] };
  for (const mesh of meshes) {
    const start = out.position.length / 3;
    for (const key of ['position', 'normal', 'joints', 'weights', 'colour']) for (const v of mesh[key]) out[key].push(v);
    for (const v of mesh.index) out.index.push(v + start);
  }
  return out;
}
const both = (make) => [make(1), make(-1)];

// ------------------------------------------------------------------ skin
const face = [
  { bone: 'head', k: 0.1, d: egg([0, 7.83, -0.07], [0.365, 0.38, 0.45]) },
  { bone: 'head', k: 0.14, d: egg([0, 7.6, 0.08], [0.298, 0.4, 0.305]) },
  { bone: 'head', k: 0.12, d: egg([0, 7.375, 0.13], [0.205, 0.163, 0.222]) },
  { bone: 'head', k: 0.08, d: ball([0, 7.252, 0.302], 0.07) },
  ...both((s) => ({ bone: 'head', k: 0.12, d: bar([s * 0.22, 7.5, -0.01], [s * 0.062, 7.25, 0.235], 0.062) })),
  ...both((s) => ({ bone: 'head', k: 0.13, d: egg([s * 0.172, 7.54, 0.222], [0.1, 0.085, 0.082]) })),
  ...both((s) => ({ bone: 'head', k: 0.1, d: bar([s * 0.07, 7.82, 0.33], [s * 0.215, 7.83, 0.25], 0.026) })),
  ...both((s) => ({ minus: true, k: 0.07, d: egg([s * 0.15, 7.705, 0.405], [0.094, 0.052, 0.068]) })),
  { bone: 'head', k: 0.055, d: bar([0, 7.79, 0.345], [0, 7.55, 0.425], 0.032, 0.038) },
  { bone: 'head', k: 0.035, d: ball([0, 7.53, 0.43], 0.045) },
  ...both((s) => ({ bone: 'head', k: 0.03, d: egg([s * 0.042, 7.518, 0.395], [0.028, 0.026, 0.038]) })),
  ...both((s) => ({ minus: true, k: 0.012, d: ball([s * 0.026, 7.487, 0.413], 0.013) })),
  { bone: 'head', k: 0.06, d: egg([0, 7.385, 0.3], [0.15, 0.09, 0.085]) },
  { bone: 'head', k: 0.03, d: egg([0, 7.396, 0.341], [0.108, 0.021, 0.056]) },
  { bone: 'head', k: 0.02, d: egg([0, 7.354, 0.37], [0.078, 0.023, 0.03]) },
  { minus: true, k: 0.022, d: egg([0, 7.376, 0.398], [0.095, 0.01, 0.028]) },
  { minus: true, k: 0.05, d: egg([0, 7.31, 0.385], [0.06, 0.014, 0.03]) },
];
const neck = [
  { bone: 'neck', k: 0.12, d: bar([0, 7.38, -0.09], [0, 6.82, -0.1], 0.168, 0.18) },
  ...both((s) => ({ bone: 'neck', k: 0.12, d: bar([s * 0.17, 7.32, -0.1], [s * 0.05, 6.72, 0.09], 0.02, 0.016) })),
  ...both((s) => ({ bone: 'chest', k: 0.14, d: egg([s * 0.33, 6.7, 0], [0.24, 0.09, 0.13]) })),
  ...both((s) => ({ bone: 'chest', k: 0.14, d: bar([s * 0.08, 6.98, -0.16], [s * 0.58, 6.66, -0.08], 0.09, 0.11) })),
  ...both((s) => ({ bone: 'chest', k: 0.11, d: bar([s * 0.07, 6.65, 0.155], [s * 0.58, 6.7, 0.03], 0.024) })),
  { bone: 'chest', k: 0.12, d: egg([0, 6.25, 0], [0.56, 0.5, 0.3]) },
];
const SKIN = [0.73, 0.47, 0.33];
const paintSkin = (p) => {
  let c = SKIN;
  const lip = 1 - smooth(0.0, 0.016, Math.min(
    egg([0, 7.392, 0.35], [0.112, 0.022, 0.06])(p),
    egg([0, 7.356, 0.37], [0.084, 0.021, 0.04])(p)));
  c = lerp(c, [0.56, 0.25, 0.21], lip * 0.75);
  const parting = 1 - smooth(0.0, 0.012, egg([0, 7.375, 0.36], [0.1, 0.005, 0.06])(p));
  c = lerp(c, [0.3, 0.11, 0.1], parting * 0.7);
  const blush = Math.max(...both((s) => 1 - smooth(0.02, 0.17, len(sub(p, [s * 0.19, 7.54, 0.25])))));
  c = lerp(c, [0.78, 0.38, 0.28], blush * 0.3);
  // Fine hair softens the edge of the scalp.
  const edge = 0.45 * smooth(7.62, 7.95, p[1]) * smooth(-0.012, 0.02, egg([0, 7.52, 0.36], [0.285, 0.505, 0.42])(p));
  c = lerp(c, [0.17, 0.1, 0.08], edge);
  const lid = Math.max(...both((s) => 1 - smooth(0.05, 0.13, len(sub(p, [s * 0.15, 7.72, 0.33])))));
  return lerp(c, [0.45, 0.25, 0.18], lid * 0.3);
};
const head = sculpt({ parts: [...face, ...neck], min: [-0.75, 6.35, -0.62], max: [0.75, 8.3, 0.56], cell: 0.0165, blend: 0.09, paint: paintSkin });

const along = (a, b, t, off = [0, 0, 0]) => add(lerp(a, b, t), off);
const arm = sculpt({
  parts: [
    { bone: 'shoulderL', k: 0.1, d: egg(along(SHOULDER, ELBOW, 0.12, [0.03, 0, 0]), [0.2, 0.25, 0.2]) },
    { bone: 'shoulderL', k: 0.12, d: bar(SHOULDER, ELBOW, 0.165, 0.12) },
    { bone: 'shoulderL', k: 0.07, d: bar(along(SHOULDER, ELBOW, 0.36, [0, 0, 0.07]), along(SHOULDER, ELBOW, 0.72, [0, 0, 0.055]), 0.13, 0.1) },
    { bone: 'shoulderL', k: 0.07, d: bar(along(SHOULDER, ELBOW, 0.28, [0, 0, -0.075]), along(SHOULDER, ELBOW, 0.66, [0, 0, -0.06]), 0.12, 0.09) },
    { bone: 'elbowL', k: 0.1, d: bar(ELBOW, WRIST, 0.12, 0.08) },
    { bone: 'elbowL', k: 0.09, d: bar(along(ELBOW, WRIST, 0.12, [0.03, 0, 0.03]), along(ELBOW, WRIST, 0.45, [0.01, 0, 0.02]), 0.1, 0.075) },
  ],
  min: [0.4, 4.35, -0.35], max: [2.35, 6.95, 0.35], cell: 0.03, blend: 0.075, paint: paintSkin,
});
const phalanges = Object.entries(FINGERS).flatMap(([name, { r }]) => [0, 1, 2].map((joint) => ({
  bone: `${name}${joint + 1}L`,
  k: joint ? 0.016 : name === 'thumb' ? 0.07 : 0.03,
  d: ((a, b) => (p) => Math.min(a(p), b(p)))(
    bar(fingerPoints[name][joint], fingerPoints[name][joint + 1], mix(r[0], r[1], joint / 3), mix(r[0], r[1], (joint + 1) / 3)),
    ball(fingerPoints[name][joint], mix(r[0], r[1], joint / 3) * 1.07)),
})));
const nail = (p) => {
  let tint = 0;
  for (const name of Object.keys(FINGERS)) {
    const tip = add(lerp(fingerPoints[name][2], fingerPoints[name][3], 0.85), IN, -FINGERS[name].r[1]);
    tint = Math.max(tint, 1 - smooth(0.022, 0.03, len(sub(p, tip))));
  }
  return lerp(SKIN, [0.86, 0.6, 0.5], tint);
};
const hand = sculpt({
  parts: [
    { bone: 'elbowL', k: 0.05, d: bar(along(ELBOW, WRIST, 0.75), WRIST, 0.09, 0.08) },
    { bone: 'wristL', k: 0.07, d: egg(inHand(0.02, 0), [0.09, 0.09, 0.1]) },
    ...[0.1, 0.035, -0.035, -0.1].map((z) => ({ bone: 'wristL', k: 0.06, d: bar(inHand(0.08, z * 0.72), inHand(0.4, z * 1.12), 0.058, 0.048) })),
    { bone: 'wristL', k: 0.06, d: egg(inHand(0.17, 0.08, 0.04), [0.1, 0.13, 0.075]) },
    ...phalanges,
  ],
  min: add(WRIST, [-0.3, -0.98, -0.34]), max: add(WRIST, [0.76, 0.32, 0.64]), cell: 0.0132, blend: 0.022, paint: nail,
});
const leg = sculpt({
  parts: [
    { bone: 'hipL', k: 0.1, d: bar(HIP, KNEE, 0.29, 0.17) },
    { bone: 'kneeL', k: 0.1, d: ball(add(KNEE, [0, 0, 0.03]), 0.15) },
    { bone: 'kneeL', k: 0.12, d: bar(KNEE, ANKLE, 0.15, 0.08) },
    { bone: 'kneeL', k: 0.12, d: egg([0.32, 1.72, -0.1], [0.14, 0.42, 0.13]) },
    { bone: 'ankleL', k: 0.08, d: ball(ANKLE, 0.09) },
  ],
  min: [-0.05, 0.3, -0.42], max: [0.65, 4.7, 0.42], cell: 0.045, blend: 0.1, paint: paintSkin,
});
const toes = [0, 1, 2, 3, 4].map((toe) => {
  const x = 0.27 + toe * 0.05, z = 0.4 - toe * toe * 0.008, r = toe ? 0.027 : 0.038;
  return { bone: 'toeL', k: 0.02, d: bar([x, 0.1, z], [x + toe * 0.004, 0.08, z + 0.13 - toe * 0.012], r) };
});
const foot = sculpt({
  parts: [
    { bone: 'ankleL', k: 0.05, d: bar(ANKLE, [0.32, 0.6, -0.06], 0.085) },
    { bone: 'ankleL', k: 0.1, d: egg([0.32, 0.17, -0.16], [0.09, 0.11, 0.12]) },
    { bone: 'ankleL', k: 0.12, d: bar([0.32, 0.3, -0.02], [0.35, 0.12, 0.34], 0.09, 0.06) },
    ...[0.28, 0.41].map((x) => ({ bone: 'toeL', k: 0.07, d: ball([x, 0.11, 0.33], 0.06) })),
    { bone: 'ankleL', k: 0.1, d: bar(ANKLE, [0.32, 0.14, -0.15], 0.08, 0.09) },
    ...toes,
  ],
  min: [0.1, 0.0, -0.36], max: [0.56, 0.62, 0.62], cell: 0.0202, blend: 0.04, paint: paintSkin,
});

// ------------------------------------------------------------------ clothes
const torso = [
  { bone: 'chest', k: 0.12, d: egg([0, 6.18, -0.01], [0.585, 0.55, 0.335]) },
  ...both((s) => ({ bone: 'chest', k: 0.16, d: egg([s * 0.21, 6.1, 0.18], [0.2, 0.2, 0.17]) })),
  { bone: 'spine', k: 0.34, d: egg([0, 5.4, 0], [0.44, 0.8, 0.285]) },
  { bone: 'hips', k: 0.2, d: egg([0, 4.65, -0.02], [0.54, 0.42, 0.37]) },
  ...both((s) => ({ bone: s > 0 ? 'shoulderL' : 'shoulderR', k: 0.12, d: bar([s * 0.62, 6.6, -0.03], [s * 0.93, 6.16, -0.03], 0.21, 0.22) })),
];
const bodice = sculpt({
  parts: torso, min: [-1.25, 4.3, -0.5], max: [1.25, 6.95, 0.5], cell: 0.03, blend: 0.08,
  ripple: (p) => (Math.abs(p[0]) > 0.66 ? Math.sin(p[1] * 46 + p[0] * 30) * 0.006 : Math.sin(p[1] * 30 + Math.abs(p[0]) * 26) * 0.004 * smooth(0.24, 0.4, Math.abs(p[0]))),
  cut: (p, d) => {
    let v = smax(d, -(egg([0, 6.98, 0.3], [0.33, 0.46, 0.75])(p)), 0.03);
    const arm = dot(sub([Math.abs(p[0]), p[1], p[2]], SHOULDER), D);
    if (Math.abs(p[0]) > 0.55) v = Math.max(v, arm - 0.5);
    return v;
  },
});
const shell = (d, inner, outer) => smax(d - outer, inner - d, 0.015);
const bronze = (bone, form, cut, min, max, cell) => sculpt({ parts: [{ bone, k: 0.01, d: form }], cut: (p, d) => cut(p, d), min, max, cell });
const armT = (p) => dot(sub(p, SHOULDER), D);
const pauldrons = [0, 1, 2].map((plate) => bronze(
  'shoulderL', egg(add(add(SHOULDER, D, 0.1 + plate * 0.13), [0.035, 0.03, 0]), [0.3 - plate * 0.008, 0.3, 0.3 - plate * 0.008]),
  (p, d) => Math.max(shell(d, -0.05, 0.012 + 0.018 * smooth(0.05, 0.0, Math.abs(armT(p) - 0.21 - plate * 0.15))), armT(p) - 0.22 - plate * 0.15, -0.13 - (p[0] - SHOULDER[0]) + (plate ? 0.05 : 0)),
  [0.3, 5.7, -0.42], [1.5, 7.1, 0.42], 0.028));
const between = (a, b, t0, t1) => {
  const ab = sub(b, a), l2 = dot(ab, ab);
  return (p) => { const t = dot(sub(p, a), ab) / l2; return [t, Math.max(t0 - t, t - t1) * Math.sqrt(l2)]; };
};
const forearm = between(ELBOW, WRIST, 0.24, 0.93);
const bracer = bronze('elbowL', bar(ELBOW, WRIST, 0.185, 0.11), (p, d) => {
  const [t, end] = forearm(p);
  const rim = Math.max(smooth(0.05, 0.03, Math.abs(t - 0.27)), smooth(0.05, 0.03, Math.abs(t - 0.9)), 0.6 * smooth(0.03, 0.015, Math.abs(t - 0.58)));
  return smax(shell(d, -0.045, 0.01 + rim * 0.016), end, 0.02);
}, [1.5, 4.3, -0.28], [2.45, 5.35, 0.36], 0.019);
const shin = between(KNEE, ANKLE, -0.04, 0.9);
const greave = bronze('kneeL', (p) => smin(bar(KNEE, ANKLE, 0.185, 0.115)(p), egg([0.32, 1.72, -0.1], [0.17, 0.46, 0.16])(p), 0.12), (p, d) => {
  const [t, end] = shin(p);
  const rim = Math.max(smooth(0.03, 0.015, Math.abs(t)), smooth(0.03, 0.015, Math.abs(t - 0.87)));
  const ridge = 0.02 * smooth(0.05, 0.0, Math.abs(p[0] - 0.315)) * (p[2] > 0 ? 1 : 0);
  return smax(shell(d, -0.055, 0.01 + rim * 0.016 + ridge), end, 0.02);
}, [0, 0.4, -0.45], [0.64, 2.6, 0.45], 0.034);
const waist = (p) => egg([0, 5.02, 0], [0.475, 1.4, 0.335])(p);
const belt = sculpt({ parts: [{ bone: 'spine', k: 0.01, d: waist }, { bone: 'hips', k: 0.01, d: waist }],
  cut: (p, d) => { const y = Math.abs(p[1] - 5.0); return Math.min(Math.max(shell(d, -0.03, 0.025 + 0.02 * smooth(0.02, 0.05, y - 0.05)), y - 0.13), Math.max(egg([0, 5.0, 0.36], [0.16, 0.16, 0.07])(p), -0.9)); },
  min: [-0.62, 4.8, -0.48], max: [0.62, 5.2, 0.5], cell: 0.022 });
const sole = sculpt({ parts: [{ bone: 'ankleL', k: 0.02, d: bar([0.32, 0.04, -0.17], [0.34, 0.04, 0.12], 0.13, 0.12) }, { bone: 'toeL', k: 0.06, d: bar([0.34, 0.04, 0.2], [0.35, 0.04, 0.44], 0.13, 0.12) }],
  cut: (p, d) => {
    const straps = Math.max(Math.min(...[[0.27, 0.05], [0.02, 0.055]].map(([z, w]) => Math.abs(p[2] - z + (p[1] - 0.12) * 0.5) - w / 2)), Math.abs(Math.min(bar([0.32, 0.3, -0.02], [0.35, 0.12, 0.34], 0.105, 0.078)(p), ball([0.345, 0.11, 0.33], 0.125)(p))) - 0.02);
    return Math.min(Math.max(d, Math.abs(p[1] - 0.035) - 0.03), Math.max(straps, 0.06 - p[1]));
  },
  min: [0.1, -0.02, -0.36], max: [0.58, 0.5, 0.62], cell: 0.0165 });

// ----------------------------------------------------------- hair at the scalp
const scalp = sculpt({
  parts: [{ bone: 'head', k: 0.08, d: egg([0, 7.835, -0.085], [0.4, 0.405, 0.47]) }, { bone: 'head', k: 0.15, d: egg([0, 7.55, -0.24], [0.34, 0.42, 0.29]) }],
  min: [-0.5, 7.05, -0.66], max: [0.5, 8.35, 0.46], cell: 0.0165,
  ripple: (p) => {
    const around = Math.atan2(p[0], p[1] - 7.5 + p[2] * 0.35);
    return Math.sin(around * 34) * 0.003 + 0.014 * smooth(0.03, 0.0, Math.abs(p[0])) * smooth(8.0, 8.15, p[1]);
  },
  cut: (p, d) => smax(d, -egg([0, 7.52, 0.36], [0.285, 0.505, 0.42])(p), 0.06),
});

// ------------------------------------------------------------------ write
const doc = new Document();
doc.createBuffer();
const buffer = doc.getRoot().listBuffers()[0];
const scene = doc.createScene('angel');
const nodes = bones.map(([name, parent, at]) => {
  const from = parent ? bones[boneIndex[parent]][2] : [0, 0, 0];
  return doc.createNode(name).setTranslation(sub(at, from));
});
bones.forEach(([, parent], i) => { if (parent) nodes[boneIndex[parent]].addChild(nodes[i]); else scene.addChild(nodes[i]); });
const inverse = new Float32Array(bones.length * 16);
bones.forEach(([, , at], i) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1], i * 16));
const skin = doc.createSkin('angel').setSkeleton(nodes[0])
  .setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(inverse).setBuffer(buffer));
nodes.forEach((node) => skin.addJoint(node));
const accessor = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
const write = (name, mesh, metal, rough) => {
  const bytes = mesh.weights.map((w) => Math.round(w * 255));
  for (let i = 0; i < bytes.length; i += 4) bytes[i] += 255 - (bytes[i] + bytes[i + 1] + bytes[i + 2] + bytes[i + 3]);
  const primitive = doc.createPrimitive()
    .setIndices(accessor('SCALAR', mesh.position.length / 3 < 65535 ? new Uint16Array(mesh.index) : new Uint32Array(mesh.index)))
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(mesh.position.map((v) => Math.round(v * 8192) / 8192))))
    .setAttribute('NORMAL', accessor('VEC3', new Int8Array(mesh.normal.map((v) => Math.round(clamp(v, -1, 1) * 127))), true))
    .setAttribute('JOINTS_0', accessor('VEC4', new Uint8Array(mesh.joints)))
    .setAttribute('WEIGHTS_0', accessor('VEC4', new Uint8Array(bytes), true))
    .setMaterial(doc.createMaterial(name).setMetallicFactor(metal).setRoughnessFactor(rough));
  if (mesh.colour.some((v) => v !== 1)) {
    const rgba = [];
    for (let i = 0; i < mesh.colour.length; i += 3) rgba.push(...mesh.colour.slice(i, i + 3).map((v) => Math.round(v ** 2.2 * 255)), 255);
    primitive.setAttribute('COLOR_0', accessor('VEC4', new Uint8Array(rgba), true));
  }
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)).setSkin(skin));
  console.log(name.padEnd(8), mesh.position.length / 3, 'points');
};
const pair = (mesh) => join(mesh, mirror(mesh));
write('skin', join(head, pair(join(arm, hand, leg, foot))), 0, 0.55);
write('bodice', bodice, 0, 0.85);
write('bronze', pair(join(...pauldrons, bracer, greave)), 1, 0.32);
write('belt', belt, 1, 0.35);
write('sandals', pair(sole), 0, 0.7);
write('scalp', scalp, 0, 0.45);
const target = resolve(dirname(fileURLToPath(import.meta.url)), '../public/models/angel.glb');
await mkdir(dirname(target), { recursive: true });
await new NodeIO().write(target, doc);
