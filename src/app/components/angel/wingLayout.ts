/** World units. A feather is FEATHER_LENGTH long; everything else is relative to it. */
export const FEATHER_LENGTH = 48;
export const FEATHER_WIDTH = 12;
const ROW_SPACING = 33;
const FEATHER_SPACING = 9.4;
/** The arm is rooted low on her back, so the wing joins along her whole torso. */
const ROOT_X = 34;
const ROOT_DROP = 0.085;
const DEEPEST_ROOT = 120;
const ARM_SAMPLES = 420;
const ARM_POINTS = 48;
const MATCH_CELL = 40;
const FULL_WING = 11000;

/**
 * Modelled on the Winged Victory of Samothrace. An "arm" rises steeply from the
 * back and feathers stream off it in overlapping layers: short coverts nearest the
 * arm, then secondaries, then long primaries. Every new list of names adds a layer.
 * Each layer is split into quills, and each quill is made of many children's feathers.
 */
type Tier = { end: number; quills: number; roundness: number };

function buildTiers(layers: number): Tier[] {
  if (layers === 1) return [{ end: 1, quills: 13, roundness: 0.13 }];
  const secondaryEnd = layers === 2 ? 0.5 : 0.74;
  const coverts = Math.max(0, layers - 2);
  const tiers: Tier[] = [];
  for (let covert = 1; covert <= coverts; covert += 1) {
    const share = covert / coverts;
    tiers.push({
      end: 0.5 * Math.pow(share, 1.12),
      quills: Math.round(mix(31, 19, share)),
      roundness: Math.min(0.05, 0.22 / coverts),
    });
  }
  tiers.push({ end: secondaryEnd, quills: 16, roundness: 0.07 });
  tiers.push({ end: 1, quills: 13, roundness: 0.13 });
  return tiers;
}

/** A complete pair of wings for one size of list. Right and left wings alternate by index. */
export type WingStage = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  rotation: Float32Array;
  /** 0 is fully lit, 1 is the deepest carved shadow. */
  shadow: Float32Array;
  /** Feather indexes from back to front, so inner tiers overlap outer ones. */
  drawOrder: Uint32Array;
  reachX: number;
  reachUp: number;
  reachDown: number;
  /** The right wing's arm, from the back to the wrist, in screen orientation. */
  armX: Float32Array;
  armY: Float32Array;
  armLength: number;
};

/** One size of list to build wings for. */
export type WingSize = { count: number; layers: number };

type Slot = { x: number; y: number; angle: number; shadow: number; row: number; out: number };

const degrees = (value: number) => (value * Math.PI) / 180;
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

/** Deterministic noise, so every visit draws the same wings. */
export function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Heading of the arm: out past the head, steeply up, then arching over at the wrist. */
function armHeading(along: number): number {
  return along < 0.35
    ? degrees(mix(66, 79, along / 0.35))
    : degrees(mix(79, 38, Math.pow((along - 0.35) / 0.65, 1.6)));
}

/** Feathers hang down at the shoulder and stream up and back at the tip. */
const featherHeading = (along: number, out: number) =>
  degrees(mix(-56, 34, Math.pow(along, 0.7)) + 9 * out);

const featherReach = (along: number) => mix(0.5, 1.35, Math.pow(along, 0.85));

function findTier(tiers: Tier[], along: number, out: number, detail: number) {
  let start = 0;
  for (const tier of tiers) {
    const across = 2 * ((along * Math.round(tier.quills * detail)) % 1) - 1;
    const end = tier.end - tier.roundness * across * across;
    if (out <= end) return { across, depth: Math.max(0, out - start) / (tier.end - start) };
    start = end;
  }
  return null;
}

function buildArm(armLength: number) {
  const armX = new Float64Array(ARM_SAMPLES);
  const armY = new Float64Array(ARM_SAMPLES);
  armX[0] = ROOT_X;
  armY[0] = -Math.min(DEEPEST_ROOT, armLength * ROOT_DROP);
  const step = armLength / (ARM_SAMPLES - 1);
  for (let sample = 1; sample < ARM_SAMPLES; sample += 1) {
    const heading = armHeading(sample / (ARM_SAMPLES - 1));
    armX[sample] = armX[sample - 1] + Math.cos(heading) * step;
    armY[sample] = armY[sample - 1] + Math.sin(heading) * step;
  }
  return { armX, armY };
}

function buildSlots(armLength: number, detail: number, tiers: Tier[]): Slot[] {
  const { armX, armY } = buildArm(armLength);
  const slots: Slot[] = [];
  const rows = Math.ceil((armLength * featherReach(1)) / ROW_SPACING);
  for (let row = 0; row < rows; row += 1) {
    const distance = (row + 0.5) * ROW_SPACING;
    let sinceLast = row % 2 === 0 ? FEATHER_SPACING / 2 : 0;
    for (let sample = 0; sample < ARM_SAMPLES; sample += 1) {
      const along = sample / (ARM_SAMPLES - 1);
      const out = distance / (armLength * featherReach(along));
      const angle = featherHeading(along, Math.min(1, out));
      armX[sample] += Math.cos(angle) * (row === 0 ? 0.5 : 1) * ROW_SPACING;
      armY[sample] += Math.sin(angle) * (row === 0 ? 0.5 : 1) * ROW_SPACING;
      if (sample === 0) continue;

      // Space feathers by the gap measured across them, so names never overlap.
      const dx = armX[sample] - armX[sample - 1];
      const dy = armY[sample] - armY[sample - 1];
      const gap = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle));
      sinceLast += gap;
      while (sinceLast >= FEATHER_SPACING) {
        sinceLast -= FEATHER_SPACING;
        const back = gap > 0 ? sinceLast / gap : 0;
        const tier = findTier(tiers, Math.min(0.9999, along - back / (ARM_SAMPLES - 1)), out, detail);
        if (!tier) continue;
        const { across, depth } = tier;
        const groove = Math.pow(Math.abs(across), 3) * 0.5;
        const underTier = out < 0.02 ? 0 : Math.exp(-depth * 5) * 0.8;
        slots.push({
          x: armX[sample] - dx * back,
          y: armY[sample] - dy * back,
          angle,
          shadow: Math.min(1, Math.max(0, groove + underTier - across * 0.16)),
          row,
          out,
        });
      }
    }
  }
  return slots;
}

/** The smallest wing with room for `count` feathers, trimmed at the quill tips to fit exactly. */
function buildWing(count: number, layers: number) {
  const tiers = buildTiers(layers);
  // Small wings get fewer, wider quills, or each would be only a feather across.
  const detail = Math.min(1, 0.4 + 0.6 * Math.sqrt(count / FULL_WING));
  let shortest = 10;
  let longest = 120 + Math.sqrt(count) * 26;
  while (buildSlots(longest, detail, tiers).length < count) longest *= 1.3;
  for (let pass = 0; pass < 11; pass += 1) {
    const middle = (shortest + longest) / 2;
    if (buildSlots(middle, detail, tiers).length >= count) longest = middle;
    else shortest = middle;
  }
  const slots = buildSlots(longest, detail, tiers)
    .sort((slotA, slotB) => slotA.out - slotB.out)
    .slice(0, count);
  return { slots, armLength: longest };
}

/**
 * Moves each feather to the nearest free slot in the next, larger wing, so nothing
 * travels far and the wings unfold evenly. Returns a slot for every old feather.
 */
function matchNearest(previous: Slot[], slots: Slot[], scale: number): number[] {
  const cellOf = (value: number) => Math.floor(value / MATCH_CELL);
  const cells = new Map<string, number[]>();
  slots.forEach((slot, place) => {
    const key = `${cellOf(slot.x)},${cellOf(slot.y)}`;
    const cell = cells.get(key);
    if (cell) cell.push(place);
    else cells.set(key, [place]);
  });

  return previous.map((old) => {
    const x = old.x * scale;
    const y = old.y * scale;
    const column = cellOf(x);
    const line = cellOf(y);
    let best = -1;
    let bestDistance = Infinity;
    let bestCell: number[] = [];
    // Search outward ring by ring, stopping once no closer slot is possible.
    for (let ring = 0; best === -1 || (ring - 1) * MATCH_CELL < Math.sqrt(bestDistance); ring += 1) {
      for (let right = -ring; right <= ring; right += 1) {
        const step = Math.abs(right) === ring ? 1 : Math.max(1, ring * 2);
        for (let up = -ring; up <= ring; up += step) {
          const cell = cells.get(`${column + right},${line + up}`);
          if (!cell) continue;
          for (const place of cell) {
            const distance = (slots[place].x - x) ** 2 + (slots[place].y - y) ** 2;
            if (distance < bestDistance) {
              bestDistance = distance;
              best = place;
              bestCell = cell;
            }
          }
        }
      }
    }
    bestCell.splice(bestCell.indexOf(best), 1);
    return best;
  });
}

/**
 * Builds whole wings at every size in `sizes` (ascending). Between two sizes each
 * feather keeps roughly the same relative place, so the wings appear to unfold,
 * and new feathers fill the gaps that open up.
 */
export function buildWingStages(sizes: WingSize[]): WingStage[] {
  /** Each feather's slot in the wing before, in feather order. */
  let previous: Slot[] = [];
  let previousLength = 1;
  return sizes.map(({ count, layers }) => {
    const perWing = Math.ceil(count / 2);
    const wing = buildWing(perWing, layers);
    const { slots } = wing;
    const arm = buildArm(wing.armLength);
    const armPoint = (_: number, point: number) =>
      Math.round((point / (ARM_POINTS - 1)) * (ARM_SAMPLES - 1));
    const places = matchNearest(previous, slots, wing.armLength / previousLength);
    const taken = new Set(places);
    const gaps = slots.map((_, place) => place).filter((place) => !taken.has(place));
    gaps.sort((placeA, placeB) => noise(placeA) - noise(placeB));
    places.push(...gaps);
    previous = places.map((place) => slots[place]);
    previousLength = wing.armLength;

    const stage: WingStage = {
      count,
      x: new Float32Array(count),
      y: new Float32Array(count),
      rotation: new Float32Array(count),
      shadow: new Float32Array(count),
      drawOrder: new Uint32Array(count),
      reachX: 0,
      reachUp: 0,
      reachDown: 0,
      armX: new Float32Array(ARM_POINTS).map(armPoint).map((sample) => arm.armX[sample]),
      armY: new Float32Array(ARM_POINTS).map(armPoint).map((sample) => -arm.armY[sample]),
      armLength: wing.armLength,
    };
    const slotOf = (index: number) => slots[places[Math.floor(index / 2)]];
    for (let index = 0; index < count; index += 1) {
      const slot = slotOf(index);
      const isRightWing = index % 2 === 0;
      const rotation = -slot.angle + (noise(index) - 0.5) * 0.04;
      stage.x[index] = isRightWing ? slot.x : -slot.x;
      stage.y[index] = -slot.y;
      stage.rotation[index] = isRightWing ? rotation : Math.PI - rotation;
      stage.shadow[index] = slot.shadow;
      stage.reachX = Math.max(stage.reachX, slot.x + FEATHER_LENGTH / 2);
      stage.reachUp = Math.max(stage.reachUp, slot.y + FEATHER_LENGTH / 2);
      stage.reachDown = Math.max(stage.reachDown, -slot.y + FEATHER_LENGTH / 2);
    }
    stage.drawOrder.set(
      Array.from({ length: count }, (_, index) => index).sort(
        (indexA, indexB) => slotOf(indexB).row - slotOf(indexA).row || indexA - indexB,
      ),
    );
    return stage;
  });
}
