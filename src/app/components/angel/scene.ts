import { gsap } from 'gsap';
import {
  Application,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
} from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { Child } from '@/lib/children/types';
import { createFeatherTexture, drawWingArm } from './artwork';
import { createClouds } from './clouds';
import { createFigure, CRADLE, FIGURE_BOUNDS, GROUND_Y } from './figure';
import { CALM, type Feeling } from './feelings';
import { createGazaMap } from './gazaMap';
import { bendPoint, createWingShader, WING_JOINT, type WingFlex } from './wingFlex';
import { createWestminster, type Landing } from './westminster';
import { buildWingStages, FEATHER_LENGTH, FEATHER_WIDTH, noise, type WingStage } from './wingLayout';

const LABEL_SIZE = 2.7;
const LABEL_MAX_WIDTH = 30;
const LABEL_FADE_START = 6;
const LABEL_FADE_END = 10;
const READING_SCALE = 9;
const MAX_SCALE = 24;
/** Sizes the wings pass through between the first feather and the first list. */
const EARLY_SIZES = [1, 60, 300, 1100, 2600];
/** The first list has three layers of feathers. Each later list adds one more. */
const FIRST_LAYERS = 3;
/** Space kept below her feet for the map, in world units. */
const MAP_FOREGROUND = 230;
const TOWN_LABEL_SIZE = 14;
/** Seconds for one full wingbeat. */
const WINGBEAT = 2.7;
/**
 * Zooming in past this range fades the figure, so she never hides a child's name.
 */
const FIGURE_FADE_START = 2.1;
const FIGURE_FADE_END = 3.4;
/** The opening shot: her bowed head and the feather in her arms. */
const OPENING = { y: -62, height: 330, width: 230, maxScale: 2 };
const SELECTED_TINT = 0xffd98a;
const LABEL_COLOUR = '27, 32, 48';
/** Clear space for the header, in screen pixels. */
const HEADER_HEIGHT = 76;

/**
 * The moment she catches one feather, as shares of its chapter. It rises past her face,
 * drifts down into her hands, is held to her heart, then goes to its place in her wings.
 */
const CATCH = { rise: 0.12, peak: 0.36, caught: 0.47, held: 0.56, release: 0.76, home: 0.97 };
const CATCH_PLACES = {
  peak: { x: 62, y: -205, rotation: 0.35, depth: 1.8 },
  palms: { x: 0, y: -16, rotation: -0.07, depth: 1.95 },
  heart: { x: 0, y: -24, rotation: -0.07, depth: 0.8 },
};
/** Share of the giving each feather spends in the air. Long, so it comes down lightly. */
const FALL = 0.34;
/** Length of a feather once it rests on an MP, in metres. */
const LANDED_LENGTH = 0.27;
/** Seconds she follows one rising feather before looking for another. */
const GLANCE = 2.8;

/** `feather` is the child whose feather she catches. `progress` runs 0 to 1. */
export type Catch = { feather: number; progress: number };

type Camera = { x: number; y: number; scale: number };

export type AngelScene = {
  /**
   * Story position. `closeness` 1 is right beside the first feather, 0 fits the wings.
   * `journey` is how far she has walked across Gaza, 0 to 1.
   * `flight` runs from standing, through a crouch and a leap, to flying at 1.
   * `visit` runs from 0 to 3: she reaches the doors of Parliament at 1, the Commons
   * chamber at 2, and every feather has landed on an MP by 3.
   * `caught` is set while she stops to catch a feather.
   */
  setStory: (shown: number, closeness: number, journey: number, flight: number, visit: number, feeling: Feeling, caught: Catch | null) => void;
  setExploring: (exploring: boolean) => void;
  select: (index: number | null) => void;
  zoomBy: (factor: number) => void;
  panBy: (screenX: number, screenY: number) => void;
  showAll: () => void;
  destroy: () => void;
};

type SceneOptions = {
  host: HTMLElement;
  placeCanvas: HTMLCanvasElement;
  figureCanvas: HTMLCanvasElement;
  labelCanvas: HTMLCanvasElement;
  children: Child[];
  /** Running totals at each list release; the wings are complete at every one. */
  milestones: number[];
  reducedMotion: boolean;
  onPick: (index: number | null) => void;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

const smooth = (value: number) => {
  const amount = clamp(value, 0, 1);
  return amount * amount * (3 - 2 * amount);
};

export async function createAngelScene(options: SceneOptions): Promise<AngelScene> {
  const { host, placeCanvas, figureCanvas, labelCanvas, children, milestones, reducedMotion, onPick } = options;
  const total = children.length;
  const firstMilestone = milestones[0] ?? total;
  const stages = buildWingStages([
    ...EARLY_SIZES.filter((size) => size < firstMilestone).map((count) => ({
      count,
      layers: count < 300 ? 1 : 2,
    })),
    ...milestones.map((count, list) => ({ count, layers: FIRST_LAYERS + list })),
  ]);
  /** The finished wings, which every feather settles into. */
  const layout = stages[stages.length - 1];

  const app = new Application();
  await app.init({
    resizeTo: host,
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: 'webgl',
  });
  host.appendChild(app.canvas);
  /** Nothing shows until the story has set the camera, or the scene would flash up at the wrong size. */
  let placed = false;
  app.stage.visible = false;

  const viewport = new Viewport({
    screenWidth: app.screen.width,
    screenHeight: app.screen.height,
    events: app.renderer.events,
  });
  viewport.drag().pinch().wheel({ smooth: 6 }).decelerate({ friction: 0.93 });
  viewport.pause = true;
  app.stage.addChild(viewport);

  const world = new Container();
  viewport.addChild(world);
  const clouds = createClouds();
  world.addChild(clouds.view);
  const map = createGazaMap();
  map.view.position.set(0, GROUND_Y);
  world.addChild(map.view);
  const figure = await createFigure(figureCanvas, reducedMotion);
  const westminster = createWestminster(placeCanvas);

  const texture = createFeatherTexture();
  const reach = layout.reachX + 400;
  /** Right wing then left. The graphics card bends the feathers, so beating them is cheap. */
  const wings = ([1, -1] as const).map((side) => {
    const joint = new Container();
    const arm = new Graphics();
    const { shader, setFlex } = createWingShader(side);
    const plumage = new ParticleContainer({
      texture,
      shader,
      boundsArea: new Rectangle(-reach, -reach, reach * 2, reach * 2),
      dynamicProperties: { position: false, rotation: false, vertex: false, color: false },
    });
    joint.addChild(arm, plumage);
    world.addChild(joint);
    return { side, joint, arm, plumage, setFlex };
  });
  const updateWings = () => wings.forEach(({ plumage }) => plumage.update());
  /** White marble: only the carved shadows between quills and under each tier are darker. */
  function marble(index: number, shadow: number): number {
    const shade = shadow * 82 + noise(index + 9) * 8;
    const red = Math.round(255 - shade);
    const green = Math.round(253 - shade * 0.99);
    const blue = Math.round(248 - shade * 0.88);
    return (red << 16) | (green << 8) | blue;
  }
  const feathers = children.map((child) => {
    return new Particle({
      texture,
      x: layout.x[child.index],
      y: layout.y[child.index],
      rotation: layout.rotation[child.index],
      anchorX: 0.5,
      anchorY: 0.5,
      scaleX: FEATHER_LENGTH / texture.width,
      scaleY: FEATHER_WIDTH / texture.height,
      tint: marble(child.index, layout.shadow[child.index]),
      alpha: 0,
    });
  });
  let stacked: WingStage | null = null;
  /** Inner feathers are drawn last so each tier overlaps the one beyond it. */
  function stackFor(stage: WingStage) {
    if (stacked === stage) return;
    stacked = stage;
    for (const { plumage } of wings) plumage.particleChildren.length = 0;
    for (const index of stage.drawOrder) {
      wings[index % 2].plumage.particleChildren.push(feathers[index]);
    }
  }
  stackFor(stages[0]);
  updateWings();

  // The first child's feather starts in her arms, in front of her, then joins the wings.
  stages[0].x[0] = CRADLE.x;
  stages[0].y[0] = CRADLE.y;
  stages[0].rotation[0] = CRADLE.rotation;
  const cradled = { visible: false, index: 0, x: 0, y: 0, rotation: 0, size: CRADLE.size, depth: 0 };
  const featherImage: HTMLCanvasElement = texture.source.resource;

  const labelContext = labelCanvas.getContext('2d');
  const labelFont = getComputedStyle(labelCanvas).fontFamily;
  const labelWidths = new Map<string, number>();

  let shown = 0;
  let closeness = 1;
  let exploring = false;
  let journey = -1;
  let flight = 0;
  let visit = 0;
  let given = 0;
  let feeling = CALM;
  let caught: Catch | null = null;
  /** Where the caught feather belongs in the wings. */
  const home = { x: 0, y: 0, rotation: 0 };
  /** Feathers in the air: how many the newest ones are spread over. */
  let airborne = 1;
  const watched = { index: -1, since: 0 };
  /** 1 lets the wings beat. It eases to 0 while exploring, so the names hold still. */
  const beating = { amount: 1 };
  let limb = { armX: layout.armX, armY: layout.armY, armLength: layout.armLength };
  let wingReach = 400;
  let flex: WingFlex = { base: 0, beat: 0, phase: 0, lag: 0, ripple: 0, fold: 0, seconds: 0, reach: 400 };
  /** How far she has carried her wings from their resting place. */
  let carried = { x: 0, y: 0 };
  let walked = 0;
  let selected: number | null = null;
  let cameraTween: gsap.core.Tween | null = null;
  let labelsKey = '';
  let labelsDirty = true;

  // ---------------------------------------------------------------- feathers

  const fallWindow = (count: number) => (reducedMotion ? 1 : Math.max(1, count * 0.07));

  /** The two wing sizes either side of `count`, and how far the wings are between them. */
  function stageAt(count: number) {
    const last = stages.length - 1;
    let from = 0;
    while (from < last - 1 && count >= stages[from + 1].count) from += 1;
    const to = Math.min(last, from + 1);
    const start = Math.sqrt(stages[from].count);
    const span = Math.sqrt(stages[to].count) - start;
    const amount = span > 0 ? clamp((Math.sqrt(Math.max(1, count)) - start) / span, 0, 1) : 1;
    return { from: stages[from], to: stages[to], amount };
  }

  /** Every feather is a pure function of `shown`, so the story also runs backwards. */
  function setShown(next: number, force = false) {
    const count = clamp(next, 0, total);
    if (count === shown && !force) return;
    shown = count;
    const { from, to, amount } = stageAt(count);
    stackFor(amount === 0 ? from : to);

    // Feathers fall within a stage, never across one, so the wings are whole at every release.
    const spread = Math.max(
      1,
      Math.min(fallWindow(count), (to.count - count) * 4 + 1, count - from.count + 1),
    );
    const unfolded = mix(Math.sqrt(from.count / to.count), 1, amount);
    const visible = amount === 0 ? from.count : to.count;
    limb = {
      armX: from.armX.map((x, point) => mix(x, to.armX[point], amount)),
      armY: from.armY.map((y, point) => mix(y, to.armY[point], amount)),
      armLength: mix(from.armLength, to.armLength, amount),
    };
    wingReach = Math.max(400, mix(from.reachX, to.reachX, amount), mix(from.reachUp, to.reachUp, amount));
    for (let index = 0; index < visible; index += 1) {
      const feather = feathers[index];
      if (index < from.count) {
        feather.x = mix(from.x[index], to.x[index], amount);
        feather.y = mix(from.y[index], to.y[index], amount);
        feather.rotation = mix(from.rotation[index], to.rotation[index], amount);
        feather.tint = marble(index, mix(from.shadow[index], to.shadow[index], amount));
      } else {
        feather.x = to.x[index] * unfolded;
        feather.y = to.y[index] * unfolded;
        feather.rotation = to.rotation[index];
        feather.tint = marble(index, to.shadow[index]);
      }
      const landed = clamp((count - index) / spread, 0, 1);
      feather.alpha = Math.min(1, landed * 6);
      if (index === caught?.feather) {
        // She has this one; it is drawn with her until it reaches the wing.
        Object.assign(home, { x: feather.x, y: feather.y, rotation: feather.rotation });
        if (caught.progress < CATCH.home) feather.alpha = 0;
      }
      if (landed === 1) continue;
      // Lift off the land, climb steeply, then turn in to the wing.
      const ground = map.landPoint(index * 31);
      const risen = landed * landed * (3 - 2 * landed);
      const left = 1 - risen;
      const bend = noise(index + 3) - 0.5;
      const viaX = mix(ground.x, feather.x, 0.25) + bend * 500;
      const viaY = feather.y - 120 - noise(index + 5) * 260;
      feather.x = left * left * ground.x + 2 * left * risen * viaX + risen * risen * feather.x;
      feather.y =
        left * left * (GROUND_Y + ground.y) + 2 * left * risen * viaY + risen * risen * feather.y;
      feather.x += Math.sin(landed * 11 + index) * left * risen * 70;
      feather.rotation += left * bend * 5;
    }

    airborne = amount === 0 ? 0 : spread;
    const isCradled = from === stages[0] && amount < 1;
    cradled.visible = isCradled;
    if (isCradled) {
      const first = feathers[0];
      cradled.index = 0;
      cradled.size = mix(CRADLE.size, 1, amount);
      cradled.x = first.x;
      cradled.y = first.y;
      cradled.rotation = first.rotation;
      cradled.depth = 0.93 * clamp((cradled.size - 1) / (CRADLE.size - 1), 0, 1) + 0.02;
      first.alpha = 0;
    }
    updateWings();
    labelsDirty = true;
  }

  /** Carries the caught feather from the land to her hands, her heart, then her wings. */
  function placeCaught() {
    if (!caught || caught.progress <= CATCH.rise || caught.progress >= CATCH.home) return;
    const { progress, feather } = caught;
    const { peak, palms, heart } = CATCH_PLACES;
    const between = (start: number, end: number) => smooth((progress - start) / (end - start));
    const risen = between(CATCH.rise, CATCH.peak);
    const settled = between(CATCH.peak, CATCH.caught);
    const drawn = between(CATCH.caught, CATCH.held);
    const leaving = between(CATCH.release, CATCH.home);
    const adrift = Math.sin(risen * Math.PI) + Math.sin(settled * Math.PI) * 0.5;
    const wing = bendPoint(home.x, home.y, feather % 2 === 0 ? 1 : -1, flex);
    const along = (key: 'x' | 'y' | 'rotation' | 'depth', land: number, end: number) =>
      mix(mix(mix(mix(land, peak[key], risen), palms[key], settled), heart[key], drawn), end, leaving);
    cradled.visible = true;
    cradled.index = feather;
    cradled.x = along('x', 150, wing.x + carried.x) + Math.sin(progress * 46) * 26 * adrift;
    // It leaves upwards first, so she can look up after it.
    cradled.y = along('y', GROUND_Y + 10, wing.y + carried.y) - Math.sin(leaving * Math.PI) * 90;
    // Turn the short way round to the angle it has in the wing.
    const upright = Math.atan2(Math.sin(home.rotation), Math.cos(home.rotation));
    cradled.rotation = along('rotation', 1.1, upright) + Math.cos(progress * 46) * 0.3 * adrift;
    cradled.depth = along('depth', 1.6, -0.5);
    cradled.size = mix(mix(1.4, CRADLE.size, between(CATCH.rise, CATCH.caught)), 1, leaving);
    labelsDirty = true;
  }

  /** Chooses what she looks at: the feather she is catching, or the ground another is leaving. */
  function lookFor(seconds: number) {
    if (caught && cradled.visible) {
      return { x: cradled.x, y: cradled.y, depth: Math.max(1.2, cradled.depth), amount: 1 };
    }
    if (reducedMotion || airborne < 2 || closeness > 0.5 || flight > 0) return { x: 0, y: 300, depth: 4, amount: 0 };
    const landed = (index: number) => (shown - index) / airborne;
    const now = watched.index < 0 ? -1 : landed(watched.index);
    if (now < 0.03 || now > 0.72 || seconds - watched.since > GLANCE) {
      let best = Infinity;
      const step = Math.max(1, Math.floor(airborne / 90));
      for (let index = Math.floor(shown - airborne * 0.06); index > shown - airborne * 0.42 && index > 0; index -= step) {
        const feather = feathers[index];
        // Prefer feathers just leaving the land, on the side she has turned to.
        const side = feeling.toward < 0 ? -230 : 230;
        const distance = Math.abs(map.landPoint(index * 31).x - side) + Math.max(0, 520 - feather.y) * 0.5;
        if (index === watched.index || distance >= best) continue;
        best = distance;
        watched.index = index;
      }
      watched.since = seconds;
    }
    const target = feathers[watched.index];
    if (!target) return { x: 0, y: 300, depth: 4, amount: 0 };
    // First the place it came from, then the feather itself as it goes.
    const from = map.landPoint(watched.index * 31);
    const lifting = smooth((seconds - watched.since - GLANCE * 0.62) / 0.5) * (1 - feeling.kneel);
    return {
      x: mix(from.x, target.x, lifting),
      y: mix(GROUND_Y + from.y, target.y, lifting),
      depth: 1.4,
      amount: 1 - Math.max(feeling.cry, feeling.weep * 0.35),
    };
  }

  const placeScreen = () => ({
    width: app.screen.width,
    height: app.screen.height,
    ratio: Math.min(app.renderer.resolution, 1.5),
  });
  const landing: Landing = { x: 0, y: 0, size: 0 };

  /**
   * Sends the feathers from her wings to the MPs, about 34 to each. `amount` runs 0 to 1,
   * and like the rest of the story it can be scrolled backwards.
   */
  function setGiven(amount: number, force = false) {
    if (amount === given && !force) return;
    const wasGiving = given > 0;
    given = amount;
    if (amount === 0 && !wasGiving) return;
    const { width, height } = app.screen;
    westminster.travel(smooth(visit), smooth(visit - 1), placeScreen());
    const scale = viewport.scale.x;
    const left = viewport.center.x - width / 2 / scale;
    const top = viewport.center.y - height / 2 / scale;
    const restX = FEATHER_LENGTH / texture.width;
    const restY = FEATHER_WIDTH / texture.height;
    for (let index = 0; index < total; index += 1) {
      const feather = feathers[index];
      const lands = westminster.landsAt(index) + noise(index + 61) * 0.17;
      const flown = clamp((amount - lands + FALL) / FALL, 0, 1);
      feather.x = layout.x[index];
      feather.y = layout.y[index];
      feather.rotation = layout.rotation[index];
      feather.scaleX = restX;
      feather.scaleY = restY;
      if (flown === 0) continue;
      westminster.landing(index, app.screen, landing);
      const metre = landing.size / scale;
      // First it crosses the chamber to hang just above its MP, then it sinks, rocking less and less.
      const crossed = smooth(flown / 0.68);
      const settled = clamp((flown - 0.42) / 0.58, 0, 1);
      const above = Math.pow(1 - settled, 2);
      const away = 1 - crossed;
      const swirl = noise(index + 7) - 0.5;
      const sway = Math.sin(flown * 15 + index) * (1 - settled) * crossed;
      const endX = left + landing.x / scale + sway * metre * 0.42;
      const endY = top + landing.y / scale - above * metre * 1.5 - Math.abs(sway) * metre * 0.12;
      const viaX = mix(feather.x, endX, 0.45) + swirl * 900;
      const viaY = Math.min(feather.y, endY) - 200 - noise(index + 13) * 480;
      feather.x = away * away * feather.x + 2 * away * crossed * viaX + crossed * crossed * endX;
      feather.y = away * away * feather.y + 2 * away * crossed * viaY + crossed * crossed * endY;
      feather.rotation += crossed * swirl * 6 + sway * 0.7;
      const shrink = mix(1, (metre * LANDED_LENGTH) / FEATHER_LENGTH, crossed);
      feather.scaleX = restX * shrink;
      feather.scaleY = restY * shrink;
    }
    updateWings();
    labelsDirty = true;
  }

  function setJourney(next: number) {
    if (next === journey) return;
    journey = next;
    walked = map.walkTo(journey).walked;
    labelsDirty = true;
  }

  // ------------------------------------------------------------------ camera

  function fitCamera(count: number, bottomSpace: number): Camera {
    const { from, to, amount } = stageAt(count);
    const reachX = mix(from.reachX, to.reachX, amount);
    const reachUp = mix(from.reachUp, to.reachUp, amount);
    const reachDown = mix(from.reachDown, to.reachDown, amount);
    const halfWidth = Math.max(FIGURE_BOUNDS.halfWidth, reachX) * 1.06;
    const top = Math.min(FIGURE_BOUNDS.top, -reachUp) - 40;
    const bottom = Math.max(GROUND_Y + MAP_FOREGROUND, reachDown + 40);
    const { width, height } = app.screen;
    const usableHeight = height * (1 - bottomSpace) - HEADER_HEIGHT;
    const scale = Math.min(width / (halfWidth * 2), usableHeight / (bottom - top));
    return { x: 0, y: (top + bottom) / 2 + (height * bottomSpace - HEADER_HEIGHT) / 2 / scale, scale };
  }

  /** Mixing in 1/scale keeps the target steady on screen while zooming towards it. */
  function mixCamera(from: Camera, to: Camera, amount: number): Camera {
    const scale = Math.exp(mix(Math.log(from.scale), Math.log(to.scale), amount));
    const span = 1 / to.scale - 1 / from.scale;
    const pan = Math.abs(span * from.scale) < 0.02 ? amount : (1 / scale - 1 / from.scale) / span;
    return { x: mix(from.x, to.x, pan), y: mix(from.y, to.y, pan), scale };
  }

  function applyCamera(camera: Camera) {
    viewport.setZoom(camera.scale);
    viewport.moveCenter(camera.x, camera.y);
  }

  const currentCamera = (): Camera => ({
    x: viewport.center.x,
    y: viewport.center.y,
    scale: viewport.scale.x,
  });

  function applyStoryCamera() {
    const wide = fitCamera(shown, 0.3 - 0.23 * feeling.uncaptioned);
    if (visit > 0) {
      // She draws away from us, steadily smaller, and the building grows around her.
      const { width, height } = app.screen;
      const near = wide.scale / 1.18;
      const leaving = smooth(visit / 0.95);
      const entering = smooth((visit - 1) / 0.95);
      const scale = near * Math.pow(0.5, leaving) * Math.pow(1.3, entering);
      const aloftY = height / 2 + (WING_JOINT.y - wide.y * 0.8) * near;
      const shoulderY = mix(mix(aloftY, height * 0.47, leaving), height * 0.39, entering);
      return applyCamera({ x: 0, y: WING_JOINT.y - (shoulderY - height / 2) / scale, scale });
    }
    if (closeness <= 0) {
      // Beating wings reach further to the sides than raised ones.
      const room = 1 + 0.18 * smooth(flight);
      return applyCamera({ ...wide, scale: wide.scale / room, y: wide.y * mix(1, 0.8, smooth(flight)) });
    }
    const { width, height } = app.screen;
    const scale = Math.min(
      OPENING.maxScale,
      (height * 0.7 - HEADER_HEIGHT) / OPENING.height,
      width / OPENING.width,
    );
    const close: Camera = {
      x: 0,
      y: OPENING.y + (height * 0.3 - HEADER_HEIGHT) / 2 / scale,
      scale,
    };
    applyCamera(mixCamera(wide, close, closeness));
  }

  function flyTo(target: Camera, seconds = 1.6) {
    cameraTween?.kill();
    viewport.plugins.get('decelerate')?.reset();
    if (reducedMotion) return applyCamera(target);
    const from = currentCamera();
    const progress = { amount: 0 };
    cameraTween = gsap.to(progress, {
      amount: 1,
      duration: seconds,
      ease: 'power2.inOut',
      onUpdate: () => applyCamera(mixCamera(from, target, progress.amount)),
    });
  }

  function updateZoomLimits() {
    viewport.clampZoom({
      minScale: fitCamera(total, 0).scale * 0.7,
      maxScale: MAX_SCALE,
    });
  }

  const stopFlight = () => cameraTween?.kill();
  host.addEventListener('pointerdown', stopFlight);
  host.addEventListener('wheel', stopFlight, { passive: true });

  // --------------------------------------------------------------- selection

  function featherAt(worldX: number, worldY: number, slack: number): number | null {
    let best: number | null = null;
    let bestDistance = Infinity;
    const count = Math.floor(shown);
    for (let index = 0; index < count; index += 1) {
      const dx = worldX - layout.x[index];
      const dy = worldY - layout.y[index];
      if (Math.abs(dx) > FEATHER_LENGTH || Math.abs(dy) > FEATHER_LENGTH) continue;
      const cos = Math.cos(layout.rotation[index]);
      const sin = Math.sin(layout.rotation[index]);
      const along = Math.abs(dx * cos + dy * sin);
      const across = Math.abs(dy * cos - dx * sin);
      if (along > FEATHER_LENGTH / 2 + slack || across > FEATHER_WIDTH / 2 + slack) continue;
      const distance = across + along * 0.2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    return best;
  }

  function select(index: number | null) {
    if (selected !== null) feathers[selected].tint = marble(selected, layout.shadow[selected]);
    selected = index;
    if (index !== null) {
      feathers[index].tint = SELECTED_TINT;
      const scale = clamp(viewport.scale.x, READING_SCALE * 1.2, MAX_SCALE);
      // On phones the details panel covers the lower half, so aim above it.
      const lift = app.screen.width <= 640 ? (app.screen.height * 0.2) / scale : 0;
      flyTo({ x: layout.x[index], y: layout.y[index] + lift, scale });
    }
    updateWings();
  }

  viewport.on('clicked', (event) => {
    if (!exploring) return;
    onPick(featherAt(event.world.x, event.world.y, 6 / viewport.scale.x));
  });

  const showPointer = (event: PointerEvent) => {
    if (!exploring || event.pointerType !== 'mouse' || event.buttons !== 0) return;
    const bounds = host.getBoundingClientRect();
    const point = viewport.toWorld(event.clientX - bounds.left, event.clientY - bounds.top);
    host.style.cursor = featherAt(point.x, point.y, 0) === null ? 'grab' : 'pointer';
  };
  host.addEventListener('pointermove', showPointer);

  // ------------------------------------------------------------------ labels

  function widthOf(context: CanvasRenderingContext2D, text: string): number {
    const known = labelWidths.get(text);
    if (known !== undefined) return known;
    context.font = `600 20px ${labelFont}`;
    const width = context.measureText(text).width / 20;
    labelWidths.set(text, width);
    return width;
  }

  function drawTowns(context: CanvasRenderingContext2D, ratio: number) {
    const { width, height } = app.screen;
    const scale = viewport.scale.x;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.font = `500 ${TOWN_LABEL_SIZE}px ${labelFont}`;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.lineJoin = 'round';
    context.lineWidth = 4;
    context.strokeStyle = 'rgba(16, 21, 31, 0.85)';
    context.fillStyle = '#f4f1ea';
    if (map.view.alpha === 0) return;
    context.globalAlpha = map.view.alpha;
    let clearFrom = -Infinity;
    for (const town of map.towns) {
      const worldX = (town.x - map.view.pivot.x) * map.view.scale.x;
      const worldY = (town.y - map.view.pivot.y) * map.view.scale.y + map.view.y;
      const x = (worldX - viewport.center.x) * scale + width / 2;
      const y = (worldY - viewport.center.y) * scale + height / 2 + 12 * scale + 5;
      const half = context.measureText(town.name).width / 2;
      if (x + half < 0 || x - half > width || x - half < clearFrom) continue;
      clearFrom = x + half + 8;
      context.strokeText(town.name, x, y);
      context.fillText(town.name, x, y);
    }
    context.globalAlpha = 1;
  }

  function drawCradledName(context: CanvasRenderingContext2D, ratio: number) {
    const size = cradled.size * viewport.scale.x;
    const opacity = clamp((LABEL_SIZE * size - LABEL_FADE_START) / 3, 0, 1);
    if (!cradled.visible || opacity === 0) return;
    const cos = Math.cos(cradled.rotation) * ratio;
    const sin = Math.sin(cradled.rotation) * ratio;
    const x = (cradled.x - viewport.center.x) * viewport.scale.x + app.screen.width / 2;
    const y = (cradled.y - viewport.center.y) * viewport.scale.x + app.screen.height / 2;
    context.setTransform(cos, sin, -sin, cos, x * ratio, y * ratio);
    context.fillStyle = `rgba(${LABEL_COLOUR}, ${opacity})`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const child = children[cradled.index];
    [child.englishName, child.arabicName].forEach((line, lineIndex) => {
      const fontSize = Math.min(LABEL_SIZE, LABEL_MAX_WIDTH / widthOf(context, line)) * size;
      context.font = `600 ${fontSize}px ${labelFont}`;
      context.fillText(line, 2 * size, (lineIndex === 0 ? -1.6 : 1.7) * size);
    });
  }

  /** Names are drawn on a 2D canvas so they stay sharp and Arabic letters join correctly. */
  function drawLabels() {
    if (!labelContext) return;
    const { width, height } = app.screen;
    const scale = viewport.scale.x;
    const { x: centreX, y: centreY } = viewport.center;
    const key = `${width}|${height}|${scale}|${centreX}|${centreY}`;
    if (key === labelsKey && !labelsDirty) return;
    labelsKey = key;
    labelsDirty = false;

    const ratio = app.renderer.resolution;
    if (labelCanvas.width !== Math.round(width * ratio) || labelCanvas.height !== Math.round(height * ratio)) {
      labelCanvas.width = Math.round(width * ratio);
      labelCanvas.height = Math.round(height * ratio);
    }
    labelContext.setTransform(1, 0, 0, 1, 0, 0);
    labelContext.clearRect(0, 0, labelCanvas.width, labelCanvas.height);

    drawTowns(labelContext, ratio);
    drawCradledName(labelContext, ratio);

    const pixels = LABEL_SIZE * scale;
    const opacity = clamp((pixels - LABEL_FADE_START) / (LABEL_FADE_END - LABEL_FADE_START), 0, 1);
    if (opacity === 0) return;
    labelContext.fillStyle = `rgba(${LABEL_COLOUR}, ${opacity})`;
    labelContext.textAlign = 'center';
    labelContext.textBaseline = 'middle';

    const halfWidth = width / 2 / scale + FEATHER_LENGTH;
    const halfHeight = height / 2 / scale + FEATHER_LENGTH;
    const count = Math.floor(shown);
    const moving = beating.amount > 0;
    // Names follow the wings while they beat.
    labelsDirty = moving && !reducedMotion;
    for (let index = 0; index < count; index += 1) {
      const feather = feathers[index];
      const bent = moving ? bendPoint(feather.x, feather.y, index % 2 === 0 ? 1 : -1, flex) : null;
      const dx = (bent ? bent.x + carried.x : feather.x) - centreX;
      const dy = (bent ? bent.y + carried.y : feather.y) - centreY;
      if (Math.abs(dx) > halfWidth || Math.abs(dy) > halfHeight || feather.alpha < 0.9) continue;
      const rotation = feather.rotation + (bent?.turn ?? 0);
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      // Nudge towards the tip: the quill end is covered by the next row of feathers.
      const x = (dx + cos * 5) * scale + width / 2;
      const y = (dy + sin * 5) * scale + height / 2;
      const flip = cos < 0 ? -1 : 1;
      labelContext.setTransform(
        cos * flip * ratio, sin * flip * ratio, -sin * flip * ratio, cos * flip * ratio, x * ratio, y * ratio,
      );
      const { englishName, arabicName } = children[index];
      const lines = [englishName, arabicName];
      lines.forEach((line, lineIndex) => {
        const size = Math.min(LABEL_SIZE, LABEL_MAX_WIDTH / widthOf(labelContext, line)) * scale;
        labelContext.font = `600 ${size}px ${labelFont}`;
        labelContext.fillText(line, 0, (lineIndex === 0 ? -1.6 : 1.7) * scale);
      });
    }
  }

  // -------------------------------------------------------------- lifecycle

  let lastClimb = 0;
  const pose = () => {
    if (!placed) return;
    const near = (viewport.scale.x - FIGURE_FADE_START) / (FIGURE_FADE_END - FIGURE_FADE_START);
    const elapsed = Math.min(0.1, app.ticker.deltaMS / 1000);
    const seconds = reducedMotion ? 0 : performance.now() / 1000;

    // Crouch with the wings drawn up, leap on one great downstroke, then beat steadily.
    const crouch = flight < 0.3 ? Math.sin((flight / 0.3) * Math.PI) : 0;
    const lift = smooth((flight - 0.18) / 0.5);
    const flying = smooth((flight - 0.34) / 0.25);
    const downstroke = 38 * smooth((flight - 0.16) / 0.2);
    const visiting = exploring ? 0 : visit;
    const turn = smooth((visiting - 0.02) / 0.42);
    const soar = smooth((visiting - 0.12) / 0.4) * (1 - smooth((visiting - 1.45) / 0.45));
    // Her wings come to rest before the feathers leave them.
    const calm = 1 - smooth((visiting - 1.8) / 0.24);
    const alive = (reducedMotion ? 0 : beating.amount) * calm;
    const phase = (seconds / WINGBEAT) * Math.PI * 2;
    const heave = Math.sin(phase - 0.5) * 46 * flying * alive;
    const degrees = Math.PI / 180;
    flex = {
      // Her wings answer too: they sink when she grieves and rear up when she rages.
      base: mix(
        -9 * crouch + downstroke + 9 * Math.max(feeling.weep, feeling.kneel) - 4 * feeling.fists - 7 * feeling.cry, 13, flying,
      ) * degrees * beating.amount * calm,
      beat: mix(3.4, 24, flying) * degrees * alive,
      phase,
      lag: 0.9,
      ripple: mix(0.012 + 0.02 * Math.max(feeling.fists, feeling.cry), 0.026, flying) * alive,
      fold: mix(0.03, 0.13, flying) * alive,
      seconds,
      reach: wingReach,
    };

    placeCaught();
    const during = (start: number, end: number) => (caught ? smooth((caught.progress - start) / (end - start)) : 0);
    const hug = during(CATCH.caught, CATCH.held) * (1 - during(CATCH.release - 0.04, CATCH.release + 0.05));

    const opacity = 1 - clamp(near, 0, 1);
    figureCanvas.style.opacity = String(opacity);
    if (opacity > 0) {
      const ratio = app.renderer.resolution;
      const { width, height } = app.screen;
      const scale = viewport.scale.x;
      // She comes towards us as she climbs, growing around the joint of her wings.
      const grown = 1 + (0.75 + 0.35 * smooth(visiting - 1)) * lift * beating.amount;
      const moved = figure.draw(
        {
          walked,
          sorrow: Math.max(clamp(closeness * 1.5 - 0.5, 0, 1), hug * 0.62),
          offer: during(0.2, 0.34) * (1 - during(CATCH.release + 0.05, CATCH.release + 0.17)),
          stretch: during(0.26, CATCH.peak) * (1 - during(CATCH.peak, CATCH.caught)),
          hug,
          feeling,
          watch: (() => {
            const target = lookFor(seconds);
            return { ...target, amount: target.amount * (1 - hug) };
          })(),
          holding: cradled.visible && !caught ? clamp((cradled.size - 1) / (CRADLE.size - 1), 0, 1) : 0,
          crouch,
          lift,
          heave,
          turn,
          soar,
          give: smooth((visiting - 1.85) / 0.3),
          feather: cradled.visible
            ? {
                image: featherImage,
                x: cradled.x,
                y: cradled.y,
                rotation: cradled.rotation,
                width: FEATHER_LENGTH * cradled.size,
                height: FEATHER_WIDTH * cradled.size,
                depth: cradled.depth,
              }
            : null,
        },
        elapsed,
        {
          width,
          height,
          ratio,
          x: viewport.center.x / grown,
          y: WING_JOINT.y + (viewport.center.y - WING_JOINT.y) / grown,
          scale: scale * grown,
        },
      );
      carried = { x: moved.x * grown * beating.amount * calm, y: moved.y * grown * beating.amount * calm };
    }

    const bent = Array.from(limb.armX, (x, point) => bendPoint(x, limb.armY[point], 1, flex));
    const bentLimb = {
      armX: bent.map((point) => point.x),
      armY: bent.map((point) => point.y),
      armLength: limb.armLength,
    };
    for (const { side, joint, arm, setFlex } of wings) {
      setFlex(flex);
      drawWingArm(arm, side, bentLimb);
      joint.position.set(carried.x, carried.y);
    }

    const climbed = lift * lift;
    map.view.y = GROUND_Y + climbed * 4200;
    map.view.scale.set(1 - climbed * 0.55);
    map.view.alpha = 1 - smooth((lift - 0.6) / 0.35);
    // From behind, her wings are nearer to us than she is.
    figureCanvas.style.zIndex = turn > 0.5 ? '2' : '4';
    for (const { arm } of wings) arm.alpha = 1 - smooth((visiting - 2.3) / 0.5);
    const arrived = smooth((visiting - 0.08) / 0.5);
    placeCanvas.style.opacity = String(arrived);
    if (arrived > 0) {
      westminster.draw(smooth(visiting), smooth(visiting - 1), given, placeScreen());
    }
    clouds.view.alpha = smooth((flight - 0.3) / 0.5) * 0.75 * (1 - smooth(visiting / 0.45));
    clouds.view.visible = clouds.view.alpha > 0;
    clouds.drift(flight * 5200 + (reducedMotion ? 0 : seconds * 190));
    if (climbed !== lastClimb) labelsDirty = true;
    lastClimb = climbed;
  };
  app.ticker.add(pose);
  app.ticker.add(() => {
    if (placed) drawLabels();
  });

  const onResize = () => {
    const camera = currentCamera();
    viewport.resize(app.screen.width, app.screen.height);
    updateZoomLimits();
    if (exploring) applyCamera(camera);
    else {
      applyStoryCamera();
      setGiven(given, true);
    }
  };
  app.renderer.on('resize', onResize);

  return {
    setStory(nextShown, nextCloseness, nextJourney, nextFlight, nextVisit, nextFeeling, nextCaught) {
      if (exploring) return;
      closeness = nextCloseness;
      flight = nextFlight;
      // Without motion, cut between the places instead of rushing through them.
      visit = reducedMotion ? Math.round(nextVisit) : nextVisit;
      // The land moves first, because rising feathers start from it.
      setJourney(nextJourney);
      feeling = nextFeeling;
      // A caught feather leaves the wings and returns to them, so place them afresh around it.
      const replace = caught !== null || nextCaught !== null;
      caught = nextCaught;
      setShown(nextShown, replace);
      applyStoryCamera();
      setGiven(clamp((visit - 2.04) / 0.9, 0, 1));
      placed = true;
      app.stage.visible = true;
    },
    setExploring(next) {
      if (next === exploring) return;
      exploring = next;
      viewport.pause = !next;
      cameraTween?.kill();
      host.style.cursor = next ? 'grab' : '';
      gsap.to(beating, { amount: next ? 0 : 1, duration: reducedMotion ? 0 : 1, overwrite: true });
      if (next) {
        closeness = 0;
        feeling = CALM;
        caught = null;
        cradled.visible = false;
        setJourney(1);
        setShown(total);
        setGiven(0);
        updateZoomLimits();
        flyTo(fitCamera(total, 0.1));
      } else {
        viewport.plugins.remove('clamp-zoom');
        select(null);
      }
    },
    select,
    zoomBy(factor) {
      const camera = currentCamera();
      const lowest = fitCamera(total, 0).scale * 0.7;
      flyTo({ ...camera, scale: clamp(camera.scale * factor, lowest, MAX_SCALE) }, 0.45);
    },
    panBy(screenX, screenY) {
      const camera = currentCamera();
      flyTo({ ...camera, x: camera.x + screenX / camera.scale, y: camera.y + screenY / camera.scale }, 0.3);
    },
    showAll: () => flyTo(fitCamera(total, 0.1)),
    destroy() {
      cameraTween?.kill();
      gsap.killTweensOf(beating);
      figure.destroy();
      westminster.destroy();
      host.removeEventListener('pointerdown', stopFlight);
      host.removeEventListener('wheel', stopFlight);
      host.removeEventListener('pointermove', showPointer);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    },
  };
}
