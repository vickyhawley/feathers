import { Container, Graphics } from 'pixi.js';
import { noise } from './wingLayout';

type LonLat = [longitude: number, latitude: number];
type Point = { x: number; y: number };
export type Town = Point & { name: string };

/**
 * Outline from geoBoundaries (PSE ADM1, 2021, CC BY 4.0), simplified to within 100 metres.
 * It agrees with OpenStreetMap's coast and land border.
 */
const OUTLINE: LonLat[] = [
  [34.4914, 31.5949], [34.5676, 31.5415], [34.5659, 31.5328], [34.555, 31.522],
  [34.555, 31.5184], [34.5508, 31.5165], [34.5473, 31.5127], [34.5316, 31.5068],
  [34.5253, 31.5027], [34.5113, 31.4996], [34.4833, 31.4788], [34.4783, 31.4723],
  [34.4735, 31.4704], [34.4464, 31.4438], [34.4378, 31.4404], [34.4267, 31.4268],
  [34.407, 31.4125], [34.4022, 31.411], [34.3956, 31.4046], [34.3931, 31.4],
  [34.381, 31.3898], [34.3799, 31.3856], [34.3744, 31.3787], [34.3722, 31.37],
  [34.3677, 31.3694], [34.3656, 31.3628], [34.3739, 31.3058], [34.3672, 31.2906],
  [34.343, 31.2784], [34.333, 31.2636], [34.3195, 31.2529], [34.2932, 31.2414],
  [34.2805, 31.2292], [34.266, 31.2244], [34.2401, 31.2958], [34.2355, 31.2969],
  [34.2187, 31.3238], [34.2763, 31.372], [34.2863, 31.3827], [34.3434, 31.4311],
  [34.4181, 31.5076], [34.4299, 31.5219], [34.4291, 31.524], [34.4318, 31.5237],
  [34.4342, 31.5255], [34.4507, 31.5434],
];

/** Town centres, checked against OpenStreetMap and Wikipedia, north to south. She passes through each one. */
const TOWNS = [
  ['Beit Hanoun', [34.537, 31.539]],
  ['Jabalia', [34.483, 31.528]],
  ['Gaza City', [34.46, 31.508]],
  ['Deir al-Balah', [34.351, 31.419]],
  ['Khan Younis', [34.303, 31.344]],
  ['Rafah', [34.259, 31.273]],
] as const satisfies readonly (readonly [name: string, place: LonLat])[];

export type TownName = (typeof TOWNS)[number][0];

const CENTRE: LonLat = [34.37, 31.4];
const KM_PER_DEGREE = 111.2;
const UNITS_PER_KM = 88;
/** Foreshortening, so the map reads as ground she stands on. */
const TILT = 0.42;
/** Direction of the coast, which becomes the horizontal: north is left, south is right. */
const COAST_ANGLE = (228 * Math.PI) / 180;
const LAND_DEPTH = 34;
const CURVE_STEPS = 40;
const SCATTER_POINTS = 997;

/** Seen from the sea looking inland: a rotation and tilt, never a mirror image. */
function project([longitude, latitude]: LonLat): Point {
  const east = (longitude - CENTRE[0]) * KM_PER_DEGREE * Math.cos((CENTRE[1] * Math.PI) / 180);
  const north = (latitude - CENTRE[1]) * KM_PER_DEGREE;
  const along = east * Math.cos(COAST_ANGLE) + north * Math.sin(COAST_ANGLE);
  const inland = -east * Math.sin(COAST_ANGLE) + north * Math.cos(COAST_ANGLE);
  return { x: along * UNITS_PER_KM, y: -inland * UNITS_PER_KM * TILT };
}

/** A smooth path through every town (Catmull-Rom). */
function buildRoute(stops: Point[]): Point[] {
  const route: Point[] = [stops[0]];
  for (let leg = 0; leg < stops.length - 1; leg += 1) {
    const before = stops[Math.max(0, leg - 1)];
    const from = stops[leg];
    const to = stops[leg + 1];
    const after = stops[Math.min(stops.length - 1, leg + 2)];
    const curve = (a: number, b: number, c: number, d: number, t: number) =>
      0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let step = 1; step <= CURVE_STEPS; step += 1) {
      const t = step / CURVE_STEPS;
      route.push({
        x: curve(before.x, from.x, to.x, after.x, t),
        y: curve(before.y, from.y, to.y, after.y, t),
      });
    }
  }
  return route;
}

function isInside(outline: Point[], { x, y }: Point): boolean {
  let inside = false;
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length];
    const crosses = from.y > y !== to.y > y;
    if (crosses && x < ((to.x - from.x) * (y - from.y)) / (to.y - from.y) + from.x) inside = !inside;
  });
  return inside;
}

/** Even scatter over the whole strip. The data has no locations, so these mean nothing. */
function scatter(outline: Point[]): Point[] {
  const left = Math.min(...outline.map((point) => point.x));
  const right = Math.max(...outline.map((point) => point.x));
  const top = Math.min(...outline.map((point) => point.y));
  const bottom = Math.max(...outline.map((point) => point.y));
  const points: Point[] = [];
  for (let seed = 1; points.length < SCATTER_POINTS; seed += 1) {
    const point = {
      x: left + noise(seed) * (right - left),
      y: top + noise(seed + 0.37) * (bottom - top),
    };
    if (isInside(outline, point)) points.push(point);
  }
  return points;
}

export type GazaMap = {
  view: Container;
  towns: Town[];
  /** Moves the land so the point `journey` (0 to 1) of the route is at the origin. */
  walkTo: (journey: number) => { walked: number };
  /** Scattered points on the land, relative to where she stands. */
  landPoint: (seed: number) => Point;
};

export function createGazaMap(): GazaMap {
  const view = new Container();
  const outline = OUTLINE.map(project);
  const towns = TOWNS.map(([name, place]) => ({ name, ...project(place) }));
  const landPoints = scatter(outline);
  const route = buildRoute(towns);
  const lengths = [0];
  for (let index = 1; index < route.length; index += 1) {
    const from = route[index - 1];
    const to = route[index];
    lengths.push(lengths[index - 1] + Math.hypot(to.x - from.x, (to.y - from.y) / TILT));
  }
  const routeLength = lengths[lengths.length - 1];

  const land = new Graphics();
  const edge = outline.map(({ x, y }) => ({ x, y: y + LAND_DEPTH }));
  land.poly(edge).fill({ color: 0x141b28 }).stroke({ width: 5, color: 0x141b28, join: 'round' });
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length];
    land
      .poly([from, to, { x: to.x, y: to.y + LAND_DEPTH }, { x: from.x, y: from.y + LAND_DEPTH }])
      .fill({ color: 0x232c3c });
  });
  land
    .poly(outline)
    .fill({ color: 0x5b6474 })
    .stroke({ width: 7, color: 0xb9b6b0, alpha: 0.9, join: 'round' });
  view.addChild(land);

  const path = new Graphics();
  path.moveTo(route[0].x, route[0].y);
  for (const point of route) path.lineTo(point.x, point.y);
  path.stroke({ width: 6, color: 0x2b3547, alpha: 0.7, cap: 'round', join: 'round' });
  view.addChild(path);

  const trail = new Graphics();
  view.addChild(trail);

  const markers = new Graphics();
  for (const town of towns) {
    markers.ellipse(town.x, town.y, 24, 24 * TILT).fill({ color: 0xf4f1ea });
  }
  view.addChild(markers);

  return {
    view,
    towns,
    walkTo(journey) {
      const walked = Math.min(1, Math.max(0, journey)) * routeLength;
      let index = 1;
      while (index < route.length - 1 && lengths[index] < walked) index += 1;
      const from = route[index - 1];
      const to = route[index];
      const part = (walked - lengths[index - 1]) / (lengths[index] - lengths[index - 1] || 1);
      const x = from.x + (to.x - from.x) * part;
      const y = from.y + (to.y - from.y) * part;

      trail.clear().moveTo(route[0].x, route[0].y);
      for (let passed = 1; passed < index; passed += 1) trail.lineTo(route[passed].x, route[passed].y);
      trail.lineTo(x, y).stroke({ width: 11, color: 0xfff3d6, cap: 'round', join: 'round' });
      view.pivot.set(x, y);
      return { walked };
    },
    landPoint(seed) {
      const point = landPoints[seed % landPoints.length];
      return { x: point.x - view.pivot.x, y: point.y - view.pivot.y };
    },
  };
}
