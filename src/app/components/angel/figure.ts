import {
  ACESFilmicToneMapping, BufferAttribute, CanvasTexture, Color, DirectionalLight, HemisphereLight, MathUtils, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Quaternion, Scene, SkinnedMesh, SRGBColorSpace, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSkirt, drawStar, type Air, type Capsule } from './cloth';
import { createFace } from './face';
import type { Feeling } from './feelings';
import { createHair } from './hair';
import { aim, bend } from './rig';

/** Where her feet meet the ground, in story units. */
export const GROUND_Y = 616;
/** Where the first feather lies across her hands, and how much larger it is drawn there. */
export const CRADLE = { x: 0, y: 30, rotation: -0.07, size: 3.5 };
export const FIGURE_BOUNDS = { halfWidth: 330, top: -230, bottom: 640 };

const MODEL_URL = '/models/angel.glb';
/** Story units in one model unit. */
const UNIT = 100;
/** Ground covered by one step, in model units. */
const STEP = 1.7;
/** Part of each stride a foot spends on the ground. */
const STANCE = 0.6;
const LENS = 14;
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'] as const;

const { lerp: mix, clamp } = MathUtils;
const smooth = (value: number) => MathUtils.smoothstep(value, 0, 1);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export type HeldFeather = {
  image: HTMLCanvasElement;
  x: number;
  y: number;
  rotation: number;
  width: number;
  height: number;
  /** How far in front of her it is, in model units. */
  depth: number;
};

export type Pose = {
  /** Distance walked, in story units. Her planted foot stays fixed to the ground. */
  walked: number;
  /** 0 is upright and dry-eyed, 1 is bowed over the feather, weeping. */
  sorrow: number;
  /** 1 while her hands carry the first feather. */
  holding: number;
  crouch: number;
  /** 0 is standing, 1 is flying. */
  lift: number;
  /** Vertical push from each wingbeat, in story units, downwards. */
  heave: number;
  /** 0 faces us, 1 has turned to fly away from us. */
  turn: number;
  /** How far she leans into forward flight. */
  soar: number;
  /** 1 opens her arms to give the feathers away. */
  give: number;
  /** 1 holds her open hands out to catch a feather, and `stretch` lifts them towards it. */
  offer: number;
  stretch: number;
  /** 1 folds the caught feather against her heart. */
  hug: number;
  feeling: Feeling;
  /** What she is looking at, in story units with `depth` in model units. `amount` 1 holds her attention. */
  watch: { x: number; y: number; depth: number; amount: number };
  feather: HeldFeather | null;
};

/** What the story camera sees: its centre in story units and pixels per story unit. */
export type View = { width: number; height: number; ratio: number; x: number; y: number; scale: number };

/** Hand targets are in the model's resting space, for her left. Her right mirrors them. */
type Reach = { wrist: Vector3; along: Vector3; palm: Vector3; elbow: Vector3; curl: number; thumb: number };
const REACHES = {
  rest: { wrist: v(0.99, 4.3, 0.16), along: v(0.04, -1, 0.16), palm: v(-1, 0, -0.12), elbow: v(0.35, 0, -1), curl: 0.34, thumb: 0.2 },
  cradle: { wrist: v(0.68, 5.63, 0.62), along: v(-0.93, 0.12, 0.34), palm: v(0.1, 1, -0.12), elbow: v(0.75, -0.75, -0.35), curl: 0.3, thumb: 0.05 },
  offer: { wrist: v(0.4, 5.98, 1.42), along: v(-0.42, 0.16, 0.9), palm: v(-0.2, 1, -0.12), elbow: v(0.7, -1, -0.3), curl: 0.3, thumb: 0.08 },
  stretch: { wrist: v(0.86, 6.62, 1.4), along: v(-0.16, 0.8, 0.55), palm: v(-0.45, -0.3, 0.75), elbow: v(0.8, -1, -0.1), curl: 0.2, thumb: 0.05 },
  hug: { wrist: v(0.66, 5.72, 0.7), along: v(-0.8, 0.55, 0.06), palm: v(-0.05, 0.35, -1), elbow: v(1, -0.8, -0.15), curl: 0.24, thumb: 0.1 },
  hideFace: { wrist: v(0.5, 6.74, 0.84), along: v(-0.55, 0.72, -0.06), palm: v(-0.15, 0.1, -1), elbow: v(0.8, -1, 0), curl: 0.22, thumb: 0.1 },
  waist: { wrist: v(0.42, 5.3, 0.6), along: v(-1, 0.12, -0.2), palm: v(0, 0, -1), elbow: v(1, -0.4, -0.2), curl: 0.22, thumb: 0.05 },
  heart: { wrist: v(0.58, 5.95, 0.64), along: v(-0.92, 0.36, 0.04), palm: v(0, 0.1, -1), elbow: v(1, -0.8, -0.1), curl: 0.3, thumb: 0.1 },
  land: { wrist: v(0.5, 4.2, 1.15), along: v(-0.05, -0.9, 0.45), palm: v(0, -0.45, -0.9), elbow: v(0.9, 0.1, -0.5), curl: 0.12, thumb: 0.05 },
  fist: { wrist: v(1.12, 4.5, 0.12), along: v(0.08, -1, 0.14), palm: v(-1, 0, -0.1), elbow: v(0.7, 0, -1), curl: 1.72, thumb: 0.9 },
  cry: { wrist: v(1.95, 7.05, 0.75), along: v(0.5, 0.75, 0.35), palm: v(-0.3, 0.45, 0.85), elbow: v(0.3, -1, -0.35), curl: 0.6, thumb: 0.2 },
  crouch: { wrist: v(1.28, 4.75, -0.75), along: v(0.3, -0.8, -0.5), palm: v(-0.2, 0.3, -1), elbow: v(0.6, 0.1, -1), curl: 0.2, thumb: 0.1 },
  raised: { wrist: v(0.98, 8.72, 0.5), along: v(0.06, 1, 0.1), palm: v(-0.25, 0, 1), elbow: v(1, -0.2, 0.25), curl: 1.72, thumb: 0.9 },
  trailing: { wrist: v(1.45, 4.72, -0.42), along: v(0.5, -0.8, -0.25), palm: v(-0.5, -0.4, -0.6), elbow: v(0.4, 0.2, -1), curl: 0.16, thumb: 0.05 },
  soaring: { wrist: v(1.75, 5.35, -0.5), along: v(0.75, -0.6, -0.35), palm: v(-0.2, -0.8, -0.4), elbow: v(0.3, 0.3, -1), curl: 0.12, thumb: 0.05 },
  giving: { wrist: v(2.05, 6.35, 1.0), along: v(0.84, 0.12, 0.52), palm: v(0, 1, 0.12), elbow: v(0.1, -1, -0.35), curl: 0.14, thumb: 0 },
} satisfies Record<string, Reach>;

function blendReach(into: Reach, to: Reach, amount: number) {
  if (amount <= 0) return;
  into.wrist.lerp(to.wrist, amount);
  into.along.lerp(to.along, amount);
  into.palm.lerp(to.palm, amount);
  into.elbow.lerp(to.elbow, amount);
  into.curl = mix(into.curl, to.curl, amount);
  into.thumb = mix(into.thumb, to.thumb, amount);
}

/** Cream linen with an embroidered chest panel (qabbeh), projected from the front. */
function createBodiceTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');
  context.fillStyle = '#efe6d6';
  context.fillRect(0, 0, 2048, 1024);
  context.fillStyle = 'rgba(120, 100, 80, 0.06)';
  for (let y = 0; y < 1024; y += 4) context.fillRect(0, y, 2048, 1);
  context.fillStyle = '#7d1a22';
  context.fillRect(372, 0, 280, 1024);
  context.fillStyle = '#e8d3ac';
  for (const x of [380, 640]) context.fillRect(x, 0, 5, 1024);
  for (let y = 10; y < 1024; y += 22) {
    context.fillStyle = '#d29a3e';
    for (const x of [396, 618]) context.fillRect(x, y, 11, 11);
  }
  for (let row = 0; row < 11; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const light = (row + column) % 2 === 0;
      drawStar(context, 463 + column * 98, 46 + row * 96, 7.2, light ? '#efdcb8' : '#d8453f');
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createBodiceMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map: createBodiceTexture(), roughness: 0.86 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFront;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFront = normal.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFront;')
      .replace(
        '#include <map_fragment>',
        'vec2 stitched = vFront > 0.0 ? vMapUv : vec2(0.04, vMapUv.y);\ndiffuseColor *= texture2D(map, stitched);',
      );
  };
  return material;
}

function dress(mesh: Mesh) {
  const materials: Record<string, () => Material> = {
    skin: () => new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, sheen: 0.35, sheenRoughness: 0.5, sheenColor: 0xd8785a }),
    bodice: createBodiceMaterial,
    bronze: () => new MeshStandardMaterial({ color: 0xb98545, metalness: 1, roughness: 0.34 }),
    belt: () => new MeshStandardMaterial({ color: 0xb98545, metalness: 1, roughness: 0.36 }),
    sandals: () => new MeshStandardMaterial({ color: 0x553622, roughness: 0.75 }),
    scalp: () => new MeshPhysicalMaterial({ color: 0x24140f, roughness: 0.5 }),
  };
  const original = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const make = materials[original.name];
  if (!make) return;
  mesh.material = make();
  if (original.name === 'bodice') {
    // Laid flat across her front; the shader leaves her back plain.
    const place = mesh.geometry.getAttribute('position');
    const uv = new Float32Array(place.count * 2);
    for (let point = 0; point < place.count; point += 1) {
      uv.set([place.getX(point) / 1.9 + 0.5, (place.getY(point) - 4.75) / 1.85], point * 2);
    }
    mesh.geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  }
  original.dispose();
}

export async function createFigure(canvas: HTMLCanvasElement, reducedMotion: boolean) {
  const model = await new GLTFLoader().loadAsync(MODEL_URL);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const light = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = light.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.42;
  room.dispose();
  light.dispose();
  const sun = new DirectionalLight(0xffe9d2, 2.9);
  sun.position.set(6, 13, 11);
  sun.target.position.set(0, 4.5, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 6, bottom: -6, near: 4, far: 34 });
  const edge = new DirectionalLight(0x9dbdf5, 2.1);
  edge.position.set(-7, 8, -8);
  scene.add(sun, sun.target, edge, new HemisphereLight(0xbfd0f0, 0x4a3a34, 0.55), model.scene);
  const camera = new PerspectiveCamera(LENS, 1, 0.5, 400);

  const bone = (name: string): Object3D => {
    const found = model.scene.getObjectByName(name);
    if (!found) throw new Error(`The angel model has no "${name}" bone`);
    return found;
  };
  model.scene.updateMatrixWorld(true);
  const restOf = (name: string) => bone(name).getWorldPosition(new Vector3());
  model.scene.traverse((part) => {
    if (!(part instanceof SkinnedMesh)) return;
    dress(part);
    part.frustumCulled = false;
    part.castShadow = true;
    part.receiveShadow = true;
  });

  const hips = bone('hips');
  const spine = bone('spine');
  const chest = bone('chest');
  const neck = bone('neck');
  const head = bone('head');
  const hipsRest = restOf('hips');
  const chestRest = restOf('chest');
  const headRest = restOf('head');
  const fromHead = new Matrix4().makeTranslation(headRest.clone().negate());
  const fromChest = new Matrix4().makeTranslation(chestRest.clone().negate());
  const fromHips = new Matrix4().makeTranslation(hipsRest.clone().negate());

  const arms = (['L', 'R'] as const).map((letter) => {
    const mirror = letter === 'L' ? 1 : -1;
    const shoulderRest = restOf(`shoulder${letter}`);
    const elbowRest = restOf(`elbow${letter}`);
    const wristRest = restOf(`wrist${letter}`);
    const along = elbowRest.clone().sub(shoulderRest).normalize();
    const palm = new Vector3(mirror * along.y, -mirror * along.x, 0);
    const curlAxis = new Vector3().crossVectors(along, palm).normalize();
    const fingers = FINGERS.map((name) => {
      const joints = [1, 2, 3].map((joint) => bone(`${name}${joint}${letter}`));
      const direction = restOf(`${name}3${letter}`).sub(restOf(`${name}1${letter}`)).normalize();
      const inwards = palm.clone().multiplyScalar(0.55).add(v(0, 0, -0.85));
      return { name, joints, axis: name === 'thumb' ? direction.cross(inwards).normalize() : curlAxis };
    });
    return {
      mirror, along, palm, fingers,
      forearm: wristRest.clone().sub(elbowRest).normalize(),
      upperLength: elbowRest.distanceTo(shoulderRest),
      lowerLength: wristRest.distanceTo(elbowRest),
      shoulder: bone(`shoulder${letter}`), elbow: bone(`elbow${letter}`), wrist: bone(`wrist${letter}`),
      reach: { wrist: v(0, 0, 0), along: v(0, 0, 0), palm: v(0, 0, 0), elbow: v(0, 0, 0), curl: 0, thumb: 0 } as Reach,
    };
  });

  const legs = (['L', 'R'] as const).map((letter) => {
    const hipRest = restOf(`hip${letter}`);
    const kneeRest = restOf(`knee${letter}`);
    const ankleRest = restOf(`ankle${letter}`);
    return {
      mirror: letter === 'L' ? 1 : -1,
      thigh: kneeRest.clone().sub(hipRest).normalize(),
      shin: ankleRest.clone().sub(kneeRest).normalize(),
      upperLength: kneeRest.distanceTo(hipRest),
      lowerLength: ankleRest.distanceTo(kneeRest),
      ankleRest,
      hip: bone(`hip${letter}`), knee: bone(`knee${letter}`), ankle: bone(`ankle${letter}`), toe: bone(`toe${letter}`),
      over: { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.33, radiusTo: 0.23 } as Capsule,
      under: { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.23, radiusTo: 0.17 } as Capsule,
    };
  });

  const face = createFace();
  head.add(face.view);
  const skirt = createSkirt();
  const hair = createHair();
  scene.add(skirt.mesh, hair.mesh);

  // A soft pool of shadow on the land.
  const pool = document.createElement('canvas');
  pool.width = 128;
  pool.height = 32;
  const poolContext = pool.getContext('2d');
  if (!poolContext) throw new Error('Canvas 2D is not available');
  poolContext.scale(1, 0.25);
  const fade = poolContext.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(8, 11, 18, 0.62)');
  fade.addColorStop(1, 'rgba(8, 11, 18, 0)');
  poolContext.fillStyle = fade;
  poolContext.fillRect(0, 0, 128, 128);
  const ground = new Mesh(
    new PlaneGeometry(4.6, 0.62),
    new MeshBasicMaterial({ map: new CanvasTexture(pool), transparent: true, depthWrite: false, toneMapped: false }),
  );
  ground.position.set(0, 0.03, -2.5);
  scene.add(ground);

  const plume = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshStandardMaterial({ transparent: true, roughness: 0.8, emissive: new Color(0xffffff), emissiveIntensity: 0.32, alphaTest: 0.05 }),
  );
  plume.visible = false;
  scene.add(plume);

  // Shapes her hair and skirt rest on.
  const skull: Capsule = { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.4, radiusTo: 0.33 };
  const nape: Capsule = { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.17, radiusTo: 0.24 };
  const back: Capsule = { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.4, radiusTo: 0.38 };
  const shoulders: Capsule = { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.33, radiusTo: 0.33 };
  const pelvis: Capsule = { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.36, radiusTo: 0.36 };
  const throat: Capsule = { from: v(0, 0, 0), to: v(0, 0, 0), radiusFrom: 0.3, radiusTo: 0.36 };
  const hairRests = [skull, nape, back, shoulders, throat];
  const limbs = legs.map(({ over, under }): [Capsule, Capsule] => [over, under]);
  const skirtRests = [pelvis, ...legs.flatMap(({ over, under }) => [over, under])];

  const up = v(0, 1, 0);
  const headMatrix = new Matrix4();
  const chestMatrix = new Matrix4();
  const hipsMatrix = new Matrix4();
  const start = new Vector3();
  const target = new Vector3();
  const flying = new Vector3();
  const joint = new Vector3();
  const pole = new Vector3();
  const along = new Vector3();
  const facing = new Vector3();
  const restForward = v(0, 0, 1);
  const restBack = v(0, 0, -1);
  const air: Air = { wind: v(0, 0, 0), gust: 0, seconds: 0 };
  const headDown = new Vector3();
  const chestTurn = new Quaternion();
  /** Where her eyes and head are pointed, relative to her chest. Eased, so she looks rather than snaps. */
  const attention = { across: 0, down: 0, amount: 0 };
  let follow = 1;

  let clock = 0;
  let pending = 0;
  let settled = false;
  let lastPose: number[] = [];
  let lastWalked: number | null = null;
  let stride = 0;
  let size = '';

  function poseSkeleton(pose: Pose) {
    const { sorrow, holding, crouch, lift, heave, turn, soar, give } = pose;
    const steps = stride * (1 - lift);
    const cycle = pose.walked / UNIT / (STEP * 2);
    const phase = cycle * Math.PI * 2;
    const { grief, anger, weep, cry } = pose.feeling;
    const kneel = smooth(pose.feeling.kneel);
    const fists = Math.max(pose.feeling.fists, anger * 0.55 * steps * (1 - lift));
    // Sobs come in short catches of breath; anger makes her shake and breathe hard.
    const sobbing = Math.max(weep, kneel);
    const sob = Math.max(0, Math.sin(clock * 6.4)) * (0.55 + 0.45 * Math.sin(clock * 1.3)) * sobbing;
    const tremble = Math.sin(clock * 34) * 0.012 * Math.max(pose.feeling.fists, cry);
    const breath = Math.sin(clock * 1.6) + Math.sin(clock * 4.2) * 2.4 * Math.max(pose.feeling.fists, cry);
    const bowed = grief * steps * (1 - lift);

    // She turns towards where she is walking, and back to us when she stops.
    const standing = mix(0.3, 0, Math.max(sorrow, pose.offer, pose.hug, lift * 0.6));
    const yaw = mix(mix(standing + pose.feeling.toward, 1.18, steps), Math.PI, smooth(turn));
    const step = Math.sin(phase * 2);
    hips.position.set(
      hipsRest.x,
      hipsRest.y - 0.07 - heave / UNIT - crouch * 1.05 - kneel * 2.32 - steps * (0.17 - step * 0.045 * (1 + anger)),
      -crouch * 0.28,
    );
    hips.rotation.set(steps * 0.03 + crouch * 0.42 + kneel * 0.3 + anger * steps * 0.09 + soar * 0.85 + lift * (1 - soar) * 0.06, yaw, 0, 'YXZ');
    hips.rotation.z = steps * Math.sin(phase) * 0.035;
    const twist = steps * Math.sin(phase) * 0.13;
    spine.rotation.set(crouch * 0.2 + weep * 0.24 + kneel * 0.26 + bowed * 0.2 - cry * 0.16 + sorrow * 0.07 - soar * 0.12, twist * 0.5 - steps * 0.16, -hips.rotation.z);
    chest.rotation.set(
      weep * 0.2 + kneel * 0.2 + bowed * 0.12 - cry * 0.26 - pose.feeling.fists * 0.07 + sob * 0.09 + sorrow * 0.1 - crouch * 0.12 - soar * 0.16 - lift * 0.05 + breath * 0.008, twist - steps * 0.2 + tremble, tremble * 0.6,
    );
    chest.scale.setScalar(1 + breath * 0.004);
    // Follow the feather: neck and head share the turn and her eyes do the rest.
    const { watch } = pose;
    chest.updateWorldMatrix(true, false);
    chest.getWorldQuaternion(chestTurn).invert();
    neck.getWorldPosition(start).y += 0.75;
    target.set(watch.x / UNIT, (GROUND_Y - watch.y) / UNIT, watch.depth).sub(start).applyQuaternion(chestTurn);
    const across = clamp(Math.atan2(target.x, Math.max(0.2, target.z)), -1.15, 1.15);
    const down = clamp(-Math.atan2(target.y, Math.hypot(target.x, target.z)), -0.75, 0.95);
    attention.across += (across - attention.across) * follow;
    attention.down += (down - attention.down) * follow;
    attention.amount += (watch.amount - attention.amount) * follow;
    const heed = attention.amount * (1 - soar);
    const plain = 1 - heed;
    neck.rotation.set(sorrow * 0.2 + crouch * 0.05 - soar * 0.2 - lift * 0.07, -steps * 0.22, sorrow * 0.05);
    neck.rotation.x = neck.rotation.x * plain + attention.down * 0.34 * heed;
    neck.rotation.y = neck.rotation.y * plain + attention.across * 0.34 * heed;
    head.rotation.set(
      sorrow * 0.24 - crouch * 0.32 - soar * 0.26 - lift * (1 - soar) * 0.12 + Math.sin(clock * 0.7) * 0.012,
      -steps * 0.22 + Math.sin(clock * 0.31) * 0.05 * (1 - sorrow),
      sorrow * 0.07,
    );
    head.rotation.x = head.rotation.x * plain + attention.down * 0.42 * heed;
    head.rotation.y = head.rotation.y * plain + attention.across * 0.42 * heed;
    // She cannot take it in: her head shakes slowly, or is thrown back to cry out.
    head.rotation.y += Math.sin(clock * 2.3) * 0.17 * Math.max(weep, kneel * 0.5);
    head.rotation.x += weep * 0.12 + sob * 0.07 + bowed * 0.1 - cry * 0.5;
    neck.rotation.x += weep * 0.1 + bowed * 0.1 - cry * 0.3;
    head.rotation.z += attention.across * 0.07 * heed;
    model.scene.updateMatrixWorld(true);
    chestMatrix.multiplyMatrices(chest.matrixWorld, fromChest);
    headMatrix.multiplyMatrices(head.matrixWorld, fromHead);
    hipsMatrix.multiplyMatrices(hips.matrixWorld, fromHips);

    for (const arm of arms) {
      const { mirror, reach } = arm;
      reach.wrist.copy(REACHES.rest.wrist);
      reach.along.copy(REACHES.rest.along);
      reach.palm.copy(REACHES.rest.palm);
      reach.elbow.copy(REACHES.rest.elbow);
      reach.curl = REACHES.rest.curl;
      reach.thumb = REACHES.rest.thumb;
      blendReach(reach, REACHES.fist, smooth(fists));
      // Each arm swings with the opposite leg, further forwards than back.
      const swing = -Math.cos(phase) * mirror * steps * (1 - bowed * 0.5 + anger * 0.35);
      reach.wrist.z += swing * 0.72 + steps * 0.16;
      reach.wrist.y += Math.abs(swing) * 0.1 + Math.max(0, swing) * 0.22;
      reach.wrist.x -= Math.max(0, swing) * 0.16;
      reach.along.z += swing * 0.55;
      reach.wrist.y += breath * 0.006;
      blendReach(reach, REACHES.cradle, smooth(holding));
      blendReach(reach, mirror > 0 ? REACHES.hideFace : REACHES.waist, smooth(weep));
      blendReach(reach, mirror > 0 ? REACHES.heart : REACHES.land, kneel);
      blendReach(reach, REACHES.cry, smooth(cry));
      reach.wrist.x += tremble;
      reach.wrist.y += sob * 0.04 + tremble;
      blendReach(reach, REACHES.offer, smooth(pose.offer));
      // One hand leads.
      blendReach(reach, REACHES.stretch, smooth(pose.stretch) * (mirror > 0 ? 1 : 0.72));
      blendReach(reach, REACHES.hug, smooth(pose.hug));
      blendReach(reach, REACHES.crouch, crouch);
      blendReach(reach, mirror > 0 ? REACHES.raised : REACHES.trailing, smooth(lift));
      blendReach(reach, REACHES.soaring, smooth(turn));
      blendReach(reach, REACHES.giving, smooth(give));
      const float = lift * (1 - give) * 0.05;
      reach.wrist.y += Math.sin(clock * 1.7 + mirror) * float;

      arm.shoulder.getWorldPosition(start);
      target.copy(reach.wrist).setX(reach.wrist.x * mirror).applyMatrix4(chestMatrix);
      pole.copy(reach.elbow).setX(reach.elbow.x * mirror).transformDirection(chestMatrix);
      bend(start, target, pole, arm.upperLength, arm.lowerLength, joint);
      along.copy(joint).sub(start).normalize();
      aim(arm.shoulder, arm.along, restBack, along, pole);
      along.copy(target).sub(joint).normalize();
      aim(arm.elbow, arm.forearm, restBack, along, pole);
      along.copy(reach.along).setX(reach.along.x * mirror).transformDirection(chestMatrix);
      facing.copy(reach.palm).setX(reach.palm.x * mirror).transformDirection(chestMatrix);
      aim(arm.wrist, arm.along, arm.palm, along, facing);

      arm.fingers.forEach(({ name, joints, axis }, finger) => {
        const thumb = name === 'thumb';
        // Outer fingers curl a little more, and none hold perfectly still.
        const alive = Math.sin(clock * 1.1 + finger * 0.9 + mirror) * 0.025;
        const curl = thumb ? reach.thumb : reach.curl * (reach.curl > 1 ? 1 : 0.7 + finger * 0.14) + alive;
        joints.forEach((part, place) => {
          const share = thumb ? [0.7, 0.75, 0.7][place] : [0.82, 1.12, 0.72][place];
          part.quaternion.setFromAxisAngle(axis, curl * share);
        });
      });
    }

    for (const leg of legs) {
      const { mirror } = leg;
      leg.hip.getWorldPosition(start);
      const wide = 0.32 + crouch * 0.12;
      const footYaw = yaw + mirror * (0.14 + crouch * 0.2) * (1 - steps);
      // Standing: feet under her, turned out slightly.
      target.set(mirror * wide, leg.ankleRest.y, -0.06 + mirror * 0.1).applyAxisAngle(up, yaw);

      // Walking: on the ground the foot moves back exactly as far as she moves forward.
      const at = MathUtils.euclideanModulo(cycle + (mirror > 0 ? 0 : 0.5), 1);
      const swinging = clamp((at - STANCE) / (1 - STANCE), 0, 1);
      const front = STANCE * STEP;
      const ahead = swinging > 0 ? mix(-front, front, smooth(swinging)) : front - at * STEP * 2;
      const rise = Math.sin(swinging * Math.PI);
      const heelOff = smooth(clamp((at - 0.4) / 0.2, 0, 1)) * (swinging > 0 ? 1 - smooth(clamp(swinging * 1.5, 0, 1)) : 1);
      const toeUp = Math.max(smooth(clamp((swinging - 0.55) / 0.45, 0, 1)), swinging > 0 ? 0 : 1 - smooth(clamp(at / 0.09, 0, 1)));
      flying.set(ahead, leg.ankleRest.y + rise * 0.3 + heelOff * 0.3 + toeUp * 0.05, -mirror * 0.15);
      target.lerp(flying, steps);
      const pitchWalk = (heelOff * 0.75 - toeUp * 0.3) * steps;

      // Kneeling: both knees on the land, feet behind her.
      flying.set(mirror * 0.32, 0.27, -1).applyAxisAngle(up, yaw);
      target.lerp(flying, kneel);

      // Flying: legs trail loosely behind, never quite together.
      const kick = Math.sin(clock * 1.9 + mirror * 0.9) * 0.16;
      flying.set(mirror * 0.24, mirror > 0 ? 1.15 : 0.72, (mirror > 0 ? -1.35 : -0.55) + kick).applyMatrix4(hipsMatrix);
      target.lerp(flying, smooth(lift));

      pole.set(mirror * 0.12 + crouch * mirror * 0.45, 0, 1).applyAxisAngle(up, yaw);
      if (lift > 0) pole.lerp(facing.set(0, 0.1, 1).transformDirection(hipsMatrix), lift).normalize();
      bend(start, target, pole, leg.upperLength, leg.lowerLength, joint);
      along.copy(joint).sub(start).normalize();
      aim(leg.hip, leg.thigh, restForward, along, pole);
      leg.over.from.copy(start);
      leg.over.to.copy(joint);
      along.copy(target).sub(joint).normalize();
      aim(leg.knee, leg.shin, restForward, along, pole);
      leg.under.from.copy(joint);
      leg.under.to.copy(target);

      const pitch = pitchWalk + lift * 0.95 + kneel * 1.25;
      facing.set(0, -Math.sin(pitch), Math.cos(pitch)).applyAxisAngle(up, footYaw);
      along.set(0, -Math.cos(pitch), -Math.sin(pitch)).applyAxisAngle(up, footYaw);
      if (soar > 0) {
        along.applyAxisAngle(pole.set(1, 0, 0).applyAxisAngle(up, yaw), soar * 0.7);
        facing.applyAxisAngle(pole, soar * 0.7);
      }
      aim(leg.ankle, v(0, -1, 0), restForward, along, facing);
      leg.toe.rotation.x = -heelOff * 0.6 * steps * (1 - lift);
    }

    skull.from.set(0, 7.84, -0.05).applyMatrix4(headMatrix);
    skull.to.set(0, 7.62, -0.1).applyMatrix4(headMatrix);
    nape.from.set(0, 7.4, -0.1).applyMatrix4(headMatrix);
    nape.to.set(0, 6.8, -0.08).applyMatrix4(chestMatrix);
    throat.from.set(0, 7.3, 0.3).applyMatrix4(headMatrix);
    throat.to.set(0, 6.4, 0.34).applyMatrix4(chestMatrix);
    back.from.set(0, 6.35, 0).applyMatrix4(chestMatrix);
    back.to.set(0, 5.1, 0).applyMatrix4(chestMatrix);
    shoulders.from.set(-0.72, 6.52, -0.02).applyMatrix4(chestMatrix);
    shoulders.to.set(0.72, 6.52, -0.02).applyMatrix4(chestMatrix);
    pelvis.from.set(-0.17, 4.6, -0.02).applyMatrix4(hipsMatrix);
    pelvis.to.set(0.17, 4.6, -0.02).applyMatrix4(hipsMatrix);

    const pace = steps * 9;
    air.wind.set(-1.1 - pace, -lift * 5.5 * (1 - turn * 0.75), 0.4 - lift * 1.4 + soar * 15);
    air.gust = 1.5 + steps * 1.6 + lift * 3.2 + soar * 2.5;
    air.seconds = clock;
    headDown.set(0, -1, 0).applyQuaternion(head.getWorldQuaternion(plume.quaternion).invert());
    face.express(sorrow, { grief: Math.max(grief, weep, kneel) * (1 - lift), anger: Math.max(anger, pose.feeling.fists, cry) * (1 - sobbing) * (1 - sorrow) * (1 - lift) }, {
      across: attention.across * 0.3 * heed,
      down: attention.down * 0.3 * heed - lift * (1 - soar) * 0.22 * plain,
    }, clock, reducedMotion, headDown);
  }

  const settle = (count: number) => {
    const floor = 0.05;
    for (let step = 0; step < count; step += 1) {
      skirt.step(hips.matrixWorld, air, skirtRests, limbs, floor);
      hair.step(headMatrix, air, hairRests);
    }
  };

  /** Poses her, moves hair and cloth on by `elapsed` seconds, and draws her. */
  function draw(pose: Pose, elapsed: number, view: View) {
    const moved = lastWalked === null ? 0 : Math.abs(pose.walked - lastWalked);
    lastWalked = pose.walked;
    if (!reducedMotion) {
      clock += elapsed;
      const pace = clamp(moved / Math.max(elapsed, 0.004) / 90, 0, 1);
      stride += (pace - stride) * Math.min(1, elapsed * (pace > stride ? 6 : 2.6));
    }
    follow = reducedMotion || !settled ? 1 : 1 - Math.exp(-elapsed * 6);
    poseSkeleton(pose);

    // After a jump in the story, hang everything afresh instead of whipping it across.
    const now = [pose.sorrow, pose.crouch, pose.lift, pose.turn, pose.soar, pose.give, pose.hug, pose.feeling.kneel, pose.feeling.cry, pose.walked / 400];
    const change = Math.max(...now.map((value, index) => Math.abs(value - (lastPose[index] ?? value))));
    lastPose = now;
    if (!settled || change > (reducedMotion ? 0.002 : 0.3)) {
      skirt.reset(hips.matrixWorld);
      hair.reset(headMatrix);
      settle(settled ? 70 : 110);
      settled = true;
    } else if (!reducedMotion) {
      pending = Math.min(pending + elapsed, 2.5 / 60);
      while (pending >= 1 / 60) {
        settle(1);
        pending -= 1 / 60;
      }
    }
    skirt.show();
    hair.show(headMatrix);

    const nextSize = `${view.width}|${view.height}|${view.ratio}`;
    if (nextSize !== size) {
      size = nextSize;
      renderer.setPixelRatio(view.ratio);
      renderer.setSize(view.width, view.height, false);
      camera.aspect = view.width / view.height;
    }
    // Match the flat story camera exactly in the plane of her shoulders.
    const pixels = view.scale * UNIT;
    const distance = view.height / pixels / 2 / Math.tan(MathUtils.degToRad(LENS / 2));
    camera.near = Math.max(0.3, distance - 14);
    camera.far = distance + 16;
    camera.position.set(view.x / UNIT, (GROUND_Y - view.y) / UNIT, distance);
    camera.updateProjectionMatrix();

    ground.visible = pose.lift < 1;
    ground.material.opacity = 1 - pose.lift;
    const { feather } = pose;
    plume.visible = feather !== null;
    if (feather) {
      if (!plume.material.map) {
        plume.material.map = new CanvasTexture(feather.image);
        plume.material.map.colorSpace = SRGBColorSpace;
        plume.material.map.anisotropy = 8;
        plume.material.emissiveMap = plume.material.map;
        plume.material.needsUpdate = true;
      }
      // Nearer than her body, but shrunk so it covers the same pixels as its name.
      const nearer = feather.depth;
      const shrink = (distance - nearer) / distance;
      plume.position.set(feather.x / UNIT, (GROUND_Y - feather.y) / UNIT, 0).sub(camera.position)
        .multiplyScalar(shrink).add(camera.position);
      plume.rotation.set(0, 0, -feather.rotation);
      plume.scale.set((feather.width / UNIT) * shrink, (feather.height / UNIT) * shrink, 1);
    }
    renderer.render(scene, camera);

    // How far her shoulder blades have moved, so the wings stay attached.
    joint.set(0, 6.46, -0.25).applyMatrix4(chestMatrix);
    return { x: joint.x * UNIT, y: (6.46 - joint.y) * UNIT };
  }

  return {
    draw,
    destroy() {
      scene.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.geometry.dispose();
        const materials: Material[] = Array.isArray(part.material) ? part.material : [part.material];
        for (const material of materials) {
          if (material instanceof MeshStandardMaterial || material instanceof MeshBasicMaterial) material.map?.dispose();
          material.dispose();
        }
      });
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
