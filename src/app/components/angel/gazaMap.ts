import { Container, Graphics } from 'pixi.js';
import { noise } from './wingLayout';

type LonLat = [longitude: number, latitude: number];
type Point = { x: number; y: number };
export type Town = Point & { name: string };

/** Outline from Natural Earth 1:10m (public domain). Simplified: not for navigation. */
const OUTLINE: LonLat[] = [
  [34.4829, 31.5837], [34.5117, 31.5618], [34.5297, 31.5415], [34.5297, 31.5195],
  [34.4973, 31.4942], [34.4793, 31.4858], [34.3677, 31.3929], [34.3461, 31.3574],
  [34.3461, 31.3406], [34.3533, 31.3068], [34.3497, 31.2899], [34.3173, 31.2561],
  [34.2633, 31.224], [34.2489, 31.2122], [34.2309, 31.2595], [34.2237, 31.2764],
  [34.1985, 31.3135], [34.2237, 31.327], [34.2381, 31.3422], [34.2813, 31.376],
  [34.3029, 31.4081], [34.3497, 31.4385], [34.3677, 31.4689], [34.4433, 31.5347],
  [34.4793, 31.5786],
];

/** Approximate town centres, north to south. She passes through each one. */
const TOWNS: [name: string, place: LonLat][] = [
  ['Beit Hanoun', [34.52, 31.538]],
  ['Jabalia', [34.483, 31.528]],
  ['Gaza City', [34.452, 31.505]],
  ['Deir al-Balah', [34.351, 31.418]],
  ['Khan Younis', [34.306, 31.346]],
  ['Rafah', [34.255, 31.288]],
];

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
