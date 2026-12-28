import { gsap } from 'gsap';
import { Application, Container, Particle, ParticleContainer, Rectangle } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { Child } from '@/lib/children/types';
import { createFeatherTexture, createFigure, FIGURE_BOUNDS } from './artwork';
import { buildWingLayout, FEATHER_LENGTH, FEATHER_WIDTH, noise } from './wingLayout';

const LABEL_SIZE = 2.7;
const LABEL_MAX_WIDTH = 30;
const LABEL_FADE_START = 6;
const LABEL_FADE_END = 10;
const READING_SCALE = 9;
const MAX_SCALE = 24;
const SELECTED_TINT = 0xffd98a;
const LABEL_COLOUR = '27, 32, 48';
/** Clear space for the header, in screen pixels. */
const HEADER_HEIGHT = 76;

type Camera = { x: number; y: number; scale: number };

export type AngelScene = {
  /** Story position. `closeness` 1 is right beside the first feather, 0 fits the wings. */
  setStory: (shown: number, closeness: number) => void;
  setExploring: (exploring: boolean) => void;
  select: (index: number | null) => void;
  zoomBy: (factor: number) => void;
  panBy: (screenX: number, screenY: number) => void;
  showAll: () => void;
  destroy: () => void;
};

type SceneOptions = {
  host: HTMLElement;
  labelCanvas: HTMLCanvasElement;
  children: Child[];
  reducedMotion: boolean;
  onPick: (index: number | null) => void;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

export async function createAngelScene(options: SceneOptions): Promise<AngelScene> {
  const { host, labelCanvas, children, reducedMotion, onPick } = options;
  const total = children.length;
  const layout = buildWingLayout(total);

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
  const figure = createFigure();
  world.addChild(figure);

  const texture = createFeatherTexture();
  const reach = layout.reachX[total - 1] + 400;
  const wings = new ParticleContainer({
    texture,
    boundsArea: new Rectangle(-reach, -reach, reach * 2, reach * 2),
    dynamicProperties: { position: false, rotation: false, vertex: false, color: false },
  });
  const baseTints = new Uint32Array(total);
  const feathers = children.map((child) => {
    // White throughout, lit from above: lower feathers are only slightly dimmer.
    const depth = clamp(0.5 + layout.y[child.index] / (layout.reachUp[total - 1] * 2), 0, 1);
    const level = Math.round(255 - noise(child.index + 9) * 16 - depth * 34);
    baseTints[child.index] = (level << 16) | (level << 8) | Math.min(255, level + 6);
    return new Particle({
      texture,
      x: layout.x[child.index],
      y: layout.y[child.index],
      rotation: layout.rotation[child.index],
      anchorX: 0.5,
      anchorY: 0.5,
      scaleX: FEATHER_LENGTH / texture.width,
      scaleY: FEATHER_WIDTH / texture.height,
      tint: baseTints[child.index],
      alpha: 0,
    });
  });
  // Inner feathers are drawn last so they overlap outer ones, like real wing coverts.
  wings.particleChildren.push(...[...feathers].reverse());
  wings.update();
  world.addChild(wings);

  const labelContext = labelCanvas.getContext('2d');
  const labelFont = getComputedStyle(labelCanvas).fontFamily;
  const labelWidths = new Map<string, number>();

  let shown = 0;
  let closeness = 1;
  let exploring = false;
  let selected: number | null = null;
  let cameraTween: gsap.core.Tween | null = null;
  let labelsKey = '';
  let labelsDirty = true;

  // ---------------------------------------------------------------- feathers

  const fallWindow = (count: number) => (reducedMotion ? 1 : Math.max(1, count * 0.07));

  /** Each feather is a pure function of `shown`, so the story also runs backwards. */
  function placeFeather(index: number, count: number, spread: number) {
    const feather = feathers[index];
    const landed = clamp((count - index) / spread, 0, 1);
    const away = Math.pow(1 - landed, 2);
    const side = noise(index + 3) - 0.5;
    const distance = 160 + Math.sqrt(count) * 5;
    feather.x = layout.x[index] + away * side * distance + Math.sin(landed * 7 + index) * away * 40;
    feather.y = layout.y[index] - away * distance * (0.6 + noise(index + 5));
    feather.rotation = layout.rotation[index] + away * side * 4;
    feather.alpha = Math.min(1, landed * 2.5);
  }

  function setShown(next: number) {
    const target = clamp(next, 0, total);
    if (target === shown) return;
    const lowest = Math.min(shown, target);
    const first = Math.max(0, Math.floor(lowest - fallWindow(lowest)) - 1);
    const last = Math.min(total - 1, Math.ceil(Math.max(shown, target)));
    // The last feathers must fully land, so the window closes as the count reaches the total.
    const spread = Math.max(1, Math.min(fallWindow(target), (total - target) * 4 + 1));
    for (let index = first; index <= last; index += 1) placeFeather(index, target, spread);
    shown = target;
    wings.update();
    labelsDirty = true;
  }

  // ------------------------------------------------------------------ camera

  function fitCamera(count: number, bottomSpace: number): Camera {
    const at = clamp(Math.ceil(count) - 1, 0, total - 1);
    const halfWidth = Math.max(FIGURE_BOUNDS.halfWidth, layout.reachX[at]) * 1.06;
    const top = Math.min(FIGURE_BOUNDS.top, -layout.reachUp[at]) - 40;
    const bottom = Math.max(FIGURE_BOUNDS.bottom, layout.reachDown[at]) + 40;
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
    const wide = fitCamera(shown, 0.3);
    // The story opens on a feather alone in the dark; the angel appears as we pull back.
    figure.alpha = clamp((1 - closeness) * 2.5, 0, 1);
    if (closeness <= 0) return applyCamera(wide);
    const scale = Math.min(READING_SCALE, app.screen.width / (FEATHER_LENGTH * 1.15));
    const close: Camera = {
      x: layout.x[0],
      y: layout.y[0] + (app.screen.height * 0.13) / scale,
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
    if (selected !== null) feathers[selected].tint = baseTints[selected];
    selected = index;
    if (index !== null) {
      feathers[index].tint = SELECTED_TINT;
      const scale = clamp(viewport.scale.x, READING_SCALE * 1.2, MAX_SCALE);
      // On phones the details panel covers the lower half, so aim above it.
      const lift = app.screen.width <= 640 ? (app.screen.height * 0.2) / scale : 0;
      flyTo({ x: layout.x[index], y: layout.y[index] + lift, scale });
    }
    wings.update();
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

    const pixels = LABEL_SIZE * scale;
    const opacity = clamp((pixels - LABEL_FADE_START) / (LABEL_FADE_END - LABEL_FADE_START), 0, 1);
    if (opacity === 0) return;
    labelContext.fillStyle = `rgba(${LABEL_COLOUR}, ${opacity})`;
    labelContext.textAlign = 'center';
    labelContext.textBaseline = 'middle';

    const halfWidth = width / 2 / scale + FEATHER_LENGTH;
    const halfHeight = height / 2 / scale + FEATHER_LENGTH;
    const count = Math.floor(shown);
    for (let index = 0; index < count; index += 1) {
      const feather = feathers[index];
      const dx = feather.x - centreX;
      const dy = feather.y - centreY;
      if (Math.abs(dx) > halfWidth || Math.abs(dy) > halfHeight || feather.alpha < 0.9) continue;
      const cos = Math.cos(feather.rotation);
      const sin = Math.sin(feather.rotation);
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

  const breathe = () => {
    const amount = reducedMotion || exploring || closeness > 0 ? 0 : 0.008;
    world.scale.y = 1 + Math.sin(performance.now() / 1700) * amount;
  };
  app.ticker.add(breathe);
  app.ticker.add(drawLabels);

  const onResize = () => {
    const camera = currentCamera();
    viewport.resize(app.screen.width, app.screen.height);
    updateZoomLimits();
    if (exploring) applyCamera(camera);
    else applyStoryCamera();
  };
  app.renderer.on('resize', onResize);

  return {
    setStory(nextShown, nextCloseness) {
      if (exploring) return;
      closeness = nextCloseness;
      setShown(nextShown);
      applyStoryCamera();
    },
    setExploring(next) {
      if (next === exploring) return;
      exploring = next;
      viewport.pause = !next;
      cameraTween?.kill();
      host.style.cursor = next ? 'grab' : '';
      if (next) {
        figure.alpha = 1;
        setShown(total);
        updateZoomLimits();
        flyTo(fitCamera(total, 0.06));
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
    showAll: () => flyTo(fitCamera(total, 0.06)),
    destroy() {
      cameraTween?.kill();
      host.removeEventListener('pointerdown', stopFlight);
      host.removeEventListener('wheel', stopFlight);
      host.removeEventListener('pointermove', showPointer);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    },
  };
}
