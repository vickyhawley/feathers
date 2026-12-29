import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
  type Matrix4,
} from 'three';

/** A rounded rod that cloth and hair slide over. */
export type Capsule = { from: Vector3; to: Vector3; radiusFrom: number; radiusTo: number };

export type Air = { wind: Vector3; gust: number; seconds: number };

const STEP = 1 / 60;
const GRAVITY = -9.5;

/** Pushes one point out of every capsule. */
export function pushOut(points: Float32Array, at: number, capsules: Capsule[], margin: number) {
  for (const { from, to, radiusFrom, radiusTo } of capsules) {
    const abX = to.x - from.x;
    const abY = to.y - from.y;
    const abZ = to.z - from.z;
    const pX = points[at] - from.x;
    const pY = points[at + 1] - from.y;
    const pZ = points[at + 2] - from.z;
    const length2 = abX * abX + abY * abY + abZ * abZ || 1;
    const t = Math.min(1, Math.max(0, (pX * abX + pY * abY + pZ * abZ) / length2));
    const dX = pX - abX * t;
    const dY = pY - abY * t;
    const dZ = pZ - abZ * t;
    const radius = radiusFrom + (radiusTo - radiusFrom) * t + margin;
    const distance2 = dX * dX + dY * dY + dZ * dZ;
    if (distance2 >= radius * radius || distance2 === 0) continue;
    const push = radius / Math.sqrt(distance2) - 1;
    points[at] += dX * push;
    points[at + 1] += dY * push;
    points[at + 2] += dZ * push;
  }
}

/** Verlet step for one free point. */
export function drift(
  points: Float32Array, last: Float32Array, at: number, air: Air, catches: number, seed: number, keep: number,
) {
  const flutter =
    Math.sin(air.seconds * 2.1 + seed) * 0.6 + Math.sin(air.seconds * 3.7 + seed * 1.9) * 0.4;
  const force = [
    air.wind.x * catches + flutter * air.gust,
    GRAVITY + air.wind.y * catches,
    air.wind.z * catches + Math.sin(air.seconds * 1.7 + seed * 1.3) * air.gust,
  ];
  for (let axis = 0; axis < 3; axis += 1) {
    const now = points[at + axis];
    points[at + axis] = now + (now - last[at + axis]) * keep + force[axis] * STEP * STEP;
    last[at + axis] = now;
  }
}

/** Moves two points towards their resting distance. A pinned point does not move. */
export function hold(
  points: Float32Array, a: number, b: number, rest: number, pinned: boolean, strength = 1,
) {
  const dX = points[b] - points[a];
  const dY = points[b + 1] - points[a + 1];
  const dZ = points[b + 2] - points[a + 2];
  const distance = Math.sqrt(dX * dX + dY * dY + dZ * dZ) || 1;
  const excess = ((distance - rest) / distance) * strength * (pinned ? 1 : 0.5);
  points[b] -= dX * excess;
  points[b + 1] -= dY * excess;
  points[b + 2] -= dZ * excess;
  if (pinned) return;
  points[a] += dX * excess;
  points[a + 1] += dY * excess;
  points[a + 2] += dZ * excess;
}

const AROUND = 56;
const DOWN = 17;
const LENGTH = 4.35;
const PASSES = 7;

/** Tatreez star quarter, in cross-stitches. */
const STAR = ['#..##.', '.#.###', '..####', '####.#', '#####.', '.##..#'];
const RED = '#a3232c';

export function drawStar(
  context: CanvasRenderingContext2D, x: number, y: number, stitch: number, colour: string,
) {
  context.fillStyle = colour;
  STAR.forEach((row, down) => {
    [...row].forEach((mark, across) => {
      if (mark !== '#') return;
      for (const left of [across, -across - 1]) {
        for (const top of [down, -down - 1]) {
          context.fillRect(x + left * stitch, y + top * stitch, stitch * 0.86, stitch * 0.86);
        }
      }
    });
  });
}

function createSkirtTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');
  context.fillStyle = '#efe6d6';
  context.fillRect(0, 0, 2048, 1024);
  // A faint weave.
  context.fillStyle = 'rgba(120, 100, 80, 0.05)';
  for (let y = 0; y < 1024; y += 4) context.fillRect(0, y, 2048, 1);
  for (let x = 0; x < 2048; x += 4) context.fillRect(x, 0, 1, 1024);
  // Hem.
  context.fillStyle = RED;
  context.fillRect(0, 872, 2048, 8);
  context.fillRect(0, 990, 2048, 12);
  for (let star = 0; star < 24; star += 1) {
    const x = (star + 0.5) * (2048 / 24);
    drawStar(context, x, 935, 6.4, star % 2 === 0 ? RED : '#7a1820');
    context.fillStyle = '#c98f3a';
    context.fillRect(x + 2048 / 48 - 4, 931, 8, 8);
  }
  // Panels running down the front and sides, as on many thobes.
  for (const [centre, wide] of [[0.25, 1], [0.045, 0.6], [0.455, 0.6], [0.75, 0.6]] as const) {
    const x = centre * 2048;
    context.fillStyle = RED;
    for (const side of [-1, 1]) context.fillRect(x + side * 46 * wide - 2, 0, 4, 872);
    for (let y = 38; y < 860; y += 74 * wide) {
      drawStar(context, x, y, 5 * wide, Math.round(y / (74 * wide)) % 2 === 0 ? RED : '#7a1820');
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Her skirt: a cloth tube hung from the belt that drapes over her moving legs. */
export function createSkirt() {
  const count = AROUND * DOWN;
  const points = new Float32Array(count * 3);
  const last = new Float32Array(count * 3);
  const rows = LENGTH / (DOWN - 1);
  const index = (row: number, column: number) => (row * AROUND + ((column + AROUND) % AROUND)) * 3;
  const flare = (row: number) => {
    const down = row / (DOWN - 1);
    return 1 + 2.05 * Math.pow(down, 0.85);
  };
  const spacing = Array.from({ length: DOWN }, (_, row) =>
    Array.from({ length: AROUND }, (_, column) => {
      const at = (step: number) => {
        const turn = (step / AROUND) * Math.PI * 2;
        return [Math.cos(turn) * 0.47 * flare(row), Math.sin(turn) * (0.34 * flare(row) + 0.08 * (row / DOWN))];
      };
      const [aX, aZ] = at(column);
      const [bX, bZ] = at(column + 1);
      return Math.hypot(aX - bX, aZ - bZ);
    }),
  );
  const pin = new Vector3();
  const pinRow = (belt: Matrix4) => {
    for (let column = 0; column < AROUND; column += 1) {
      const turn = (column / AROUND) * Math.PI * 2;
      pin.set(Math.cos(turn) * 0.47, 0.4, Math.sin(turn) * 0.335).applyMatrix4(belt);
      pin.toArray(points, index(0, column));
    }
  };

  /**
   * The skirt must always hang outside both legs, even if the story jumps. For each
   * point this finds how far out the legs reach in its own direction, and keeps it beyond.
   */
  const outward = new Float32Array(AROUND * 3);
  const cover = new Float32Array(count);
  const spot = new Vector3();
  const downward = new Vector3();
  const waist = new Vector3();
  const measureCover = (belt: Matrix4, limbs: [Capsule, Capsule][]) => {
    for (let column = 0; column < AROUND; column += 1) {
      const turn = (column / AROUND) * Math.PI * 2;
      pin.set(Math.cos(turn), 0, Math.sin(turn)).transformDirection(belt).toArray(outward, column * 3);
    }
    downward.set(0, -1, 0).transformDirection(belt);
    waist.set(0, 0.4, 0).applyMatrix4(belt);
    cover.fill(-Infinity);
    for (const [thigh, shin] of limbs) {
      const thighLength = thigh.from.distanceTo(thigh.to);
      const shinLength = shin.from.distanceTo(shin.to);
      for (let row = 2; row < DOWN; row += 1) {
        const down = Math.max(0, row * rows - 0.65);
        const part = down < thighLength ? thigh : shin;
        const along = down < thighLength ? down / thighLength : Math.min(1, (down - thighLength) / shinLength);
        spot.copy(part.from).lerp(part.to, along);
        const radius = part.radiusFrom + (part.radiusTo - part.radiusFrom) * along;
        for (let column = 0; column < AROUND; column += 1) {
          const reach =
            spot.x * outward[column * 3] + spot.y * outward[column * 3 + 1] + spot.z * outward[column * 3 + 2] + radius;
          const point = row * AROUND + column;
          cover[point] = Math.max(cover[point], reach);
        }
      }
    }
  };
  const keepCovered = (at: number) => {
    const point = at / 3;
    // However hard it is blown, the skirt never rises past this share of its length.
    const lowest = Math.floor(point / AROUND) * rows * 0.66;
    const fallen =
      (points[at] - waist.x) * downward.x + (points[at + 1] - waist.y) * downward.y + (points[at + 2] - waist.z) * downward.z;
    if (fallen < lowest) {
      points[at] += downward.x * (lowest - fallen);
      points[at + 1] += downward.y * (lowest - fallen);
      points[at + 2] += downward.z * (lowest - fallen);
    }
    const way = (point % AROUND) * 3;
    const short =
      cover[point] - points[at] * outward[way] - points[at + 1] * outward[way + 1] - points[at + 2] * outward[way + 2];
    if (short <= 0) return;
    points[at] += outward[way] * short;
    points[at + 1] += outward[way + 1] * short;
    points[at + 2] += outward[way + 2] * short;
  };

  // One extra column repeats the seam so the pattern joins up.
  const wide = AROUND + 1;
  const position = new BufferAttribute(new Float32Array(wide * DOWN * 3), 3);
  const uv = new Float32Array(wide * DOWN * 2);
  const faces: number[] = [];
  for (let row = 0; row < DOWN; row += 1) {
    for (let column = 0; column < wide; column += 1) {
      uv.set([column / AROUND, 1 - row / (DOWN - 1)], (row * wide + column) * 2);
      if (row === DOWN - 1 || column === AROUND) continue;
      const corner = row * wide + column;
      faces.push(corner, corner + 1, corner + wide, corner + 1, corner + wide + 1, corner + wide);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ map: createSkirtTexture(), roughness: 0.88, side: DoubleSide }),
  );
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    /** Hangs the cloth straight down from the belt, ready to settle. */
    reset(belt: Matrix4) {
      pinRow(belt);
      for (let row = 1; row < DOWN; row += 1) {
        for (let column = 0; column < AROUND; column += 1) {
          const turn = (column / AROUND) * Math.PI * 2;
          pin.set(Math.cos(turn) * 0.47 * flare(row), 0.4 - row * rows * 0.97, Math.sin(turn) * 0.36 * flare(row));
          pin.applyMatrix4(belt).toArray(points, index(row, column));
        }
      }
      last.set(points);
    },
    /** `limbs` lists each leg as [thigh, shin]. */
    step(belt: Matrix4, air: Air, legs: Capsule[], limbs: [Capsule, Capsule][], floor: number) {
      pinRow(belt);
      measureCover(belt, limbs);
      for (let row = 1; row < DOWN; row += 1) {
        for (let column = 0; column < AROUND; column += 1) {
          const point = index(row, column);
          drift(points, last, point, air, row / DOWN, column * 0.55 - row * 0.35, 0.972);
          // The weight of the lining holds the skirt open.
          const outX = points[point] - belt.elements[12];
          const outZ = points[point + 2] - belt.elements[14];
          const push = (3.4 * STEP * STEP) / (Math.hypot(outX, outZ) || 1);
          points[point] += outX * push;
          points[point + 2] += outZ * push;
        }
      }
      for (let pass = 0; pass < PASSES; pass += 1) {
        for (let row = 1; row < DOWN; row += 1) {
          for (let column = 0; column < AROUND; column += 1) {
            const here = index(row, column);
            hold(points, index(row - 1, column), here, rows, row === 1);
            hold(points, here, index(row, column + 1), spacing[row][column], false);
            // Resists sharp folds, so the hem falls in soft waves.
            hold(points, here, index(row, column + 2), spacing[row][column] * 1.93, false, 0.12);
          }
        }
        if (pass % 2 === 1 || pass === PASSES - 1) {
          for (let point = AROUND * 3; point < points.length; point += 3) {
            pushOut(points, point, legs, 0.045);
            keepCovered(point);
            if (points[point + 1] < floor) points[point + 1] = floor;
          }
        }
      }
    },
    show() {
      for (let row = 0; row < DOWN; row += 1) {
        for (let column = 0; column < wide; column += 1) {
          const at = index(row, column);
          position.setXYZ(row * wide + column, points[at], points[at + 1], points[at + 2]);
        }
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
      // Average the normals across the seam.
      const normal = geometry.getAttribute('normal');
      for (let row = 0; row < DOWN; row += 1) {
        const a = row * wide;
        const b = a + AROUND;
        const x = normal.getX(a) + normal.getX(b);
        const y = normal.getY(a) + normal.getY(b);
        const z = normal.getZ(a) + normal.getZ(b);
        const length = Math.hypot(x, y, z) || 1;
        normal.setXYZ(a, x / length, y / length, z / length);
        normal.setXYZ(b, x / length, y / length, z / length);
      }
    },
  };
}
