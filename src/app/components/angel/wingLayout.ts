/** World units. A feather is FEATHER_LENGTH long; everything else is relative to it. */
export const FEATHER_LENGTH = 48;
export const FEATHER_WIDTH = 12;
const ROW_SPACING = 33;
const FEATHER_SPACING = 9.4;
const SHOULDER_OFFSET = 22;
const FIRST_ROW = 28;
const LOWEST_ANGLE = -1.25;
/** Kept clear of the head, so no feather hides it. */
const HIGHEST_ANGLE = 1.2;
const LONGEST_ANGLE = 1.04;
const DROOP = 0.8;

export type WingLayout = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  rotation: Float32Array;
  /** Running extents: how far the wings reach once feather i is in place. */
  reachX: Float32Array;
  reachUp: Float32Array;
  reachDown: Float32Array;
};

type Slot = { growth: number; x: number; y: number; rotation: number };

/** Relative wing length in each direction: long at the raised tip, short at the hip. */
function wingProfile(angle: number): number {
  if (angle > LONGEST_ANGLE) {
    const past = (angle - LONGEST_ANGLE) / (HIGHEST_ANGLE - LONGEST_ANGLE);
    return 1 - 0.35 * past * past;
  }
  const along = (angle - LOWEST_ANGLE) / (LONGEST_ANGLE - LOWEST_ANGLE);
  return 0.24 + 0.76 * Math.pow(along, 1.7);
}

/** Deterministic noise, so every visit draws the same wings. */
export function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function buildSlots(wingLength: number): Slot[] {
  const slots: Slot[] = [];
  let seed = 0;
  for (let row = 0, radius = FIRST_ROW; radius <= wingLength; row += 1, radius += ROW_SPACING) {
    const reach = radius / wingLength;
    const droop = DROOP * Math.pow(reach, 1.5);
    const pitch = Math.atan(1.5 * droop);
    const step = FEATHER_SPACING / Math.cos(pitch) / radius;
    for (let angle = LOWEST_ANGLE + (row % 2) * step * 0.5; angle <= HIGHEST_ANGLE; angle += step) {
      seed += 1;
      const growth = reach / wingProfile(angle);
      if (growth > 1) continue;
      const bent = angle - droop;
      const wobble = radius + (noise(seed) - 0.5) * 5;
      slots.push({
        growth,
        x: SHOULDER_OFFSET + Math.cos(bent) * wobble,
        y: -Math.sin(bent) * wobble,
        rotation: -bent + pitch + (noise(seed + 0.5) - 0.5) * 0.05,
      });
    }
  }
  return slots.sort((slotA, slotB) => slotA.growth - slotB.growth);
}

/**
 * Gives every child one fixed place. Slots are sorted by the wing size at which
 * they first fit, so any number of feathers forms a complete, smaller pair of wings.
 */
export function buildWingLayout(count: number): WingLayout {
  const perWing = Math.ceil(count / 2);
  let shortest = FIRST_ROW;
  let longest = 400 + Math.sqrt(perWing) * 60;
  for (let pass = 0; pass < 16; pass += 1) {
    const middle = (shortest + longest) / 2;
    if (buildSlots(middle).length >= perWing) longest = middle;
    else shortest = middle;
  }
  const slots = buildSlots(longest);

  const layout: WingLayout = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    rotation: new Float32Array(count),
    reachX: new Float32Array(count),
    reachUp: new Float32Array(count),
    reachDown: new Float32Array(count),
  };
  let reachX = 0;
  let reachUp = 0;
  let reachDown = 0;
  for (let index = 0; index < count; index += 1) {
    const slot = slots[Math.floor(index / 2)];
    const isRightWing = index % 2 === 0;
    layout.x[index] = isRightWing ? slot.x : -slot.x;
    layout.y[index] = slot.y;
    layout.rotation[index] = isRightWing ? slot.rotation : Math.PI - slot.rotation;
    reachX = Math.max(reachX, slot.x + FEATHER_LENGTH / 2);
    reachUp = Math.max(reachUp, -slot.y + FEATHER_LENGTH / 2);
    reachDown = Math.max(reachDown, slot.y + FEATHER_LENGTH / 2);
    layout.reachX[index] = reachX;
    layout.reachUp[index] = reachUp;
    layout.reachDown[index] = reachDown;
  }
  return layout;
}
