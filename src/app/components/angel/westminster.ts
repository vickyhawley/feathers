import {
  ACESFilmicToneMapping, AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3,
  Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Fog, Group, HemisphereLight,
  InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, PlaneGeometry,
  PointLight, RepeatWrapping, Scene, Shape, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './wingLayout';

/** Every seat in the House of Commons. The figures are nobody in particular. */
export const MP_COUNT = 650;

const { clamp, lerp: mix } = MathUtils;
const smooth = (value: number) => MathUtils.smoothstep(value, 0, 1);

// Everything here is in metres. The front doors stand at z = 0 and the chamber lies behind them.
const DOOR = { width: 6.4, height: 11.5 };
const HALL_END = -26;
const CHAMBER = { half: 16, near: HALL_END, far: -80, height: 17 };
const BENCH_ROWS = 5;
const BENCH_SEATS = 50;
const HORIZON = 0xd9bda6;

type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void;

function paint(width: number, height: number, draw: Draw, repeat?: [number, number]): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');
  draw(context, width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

/** A pointed Gothic arch, from the bottom left round to the bottom right. */
function arch(context: CanvasRenderingContext2D | Shape, x: number, y: number, width: number, height: number, up: 1 | -1) {
  const spring = height - width * 0.8;
  context.moveTo(x, y);
  context.lineTo(x, y + up * spring);
  context.quadraticCurveTo(x + width * 0.06, y + up * (spring + width * 0.55), x + width / 2, y + up * height);
  context.quadraticCurveTo(x + width * 0.94, y + up * (spring + width * 0.55), x + width, y + up * spring);
  context.lineTo(x + width, y);
}

/** One bay of the front: buttresses, two storeys of traceried windows, carved bands. */
const drawBay: Draw = (context, width, height) => {
  context.fillStyle = '#c3a578';
  context.fillRect(0, 0, width, height);
  for (let stone = 0; stone < 260; stone += 1) {
    context.fillStyle = `rgba(${noise(stone) > 0.5 ? '90, 66, 40' : '240, 220, 180'}, ${0.03 + noise(stone + 9) * 0.07})`;
    context.fillRect(noise(stone + 1) * width, Math.floor(noise(stone + 2) * 42) * (height / 42), 26, height / 42);
  }
  for (const [top, tall] of [[0.1, 0.36], [0.54, 0.4]]) {
    const base = height * (top + tall);
    context.fillStyle = '#6d5637';
    context.beginPath();
    arch(context, width * 0.19, base, width * 0.62, height * tall, -1);
    context.fill();
    const glow = context.createLinearGradient(0, base - height * tall, 0, base);
    glow.addColorStop(0, '#2c3447');
    glow.addColorStop(1, '#8a6a45');
    context.fillStyle = glow;
    for (let light = 0; light < 3; light += 1) {
      context.beginPath();
      arch(context, width * (0.235 + light * 0.18), base - 4, width * 0.15, height * tall * (light === 1 ? 0.92 : 0.84), -1);
      context.fill();
    }
    context.fillStyle = '#6d5637';
    context.fillRect(width * 0.2, base - height * tall * 0.42, width * 0.6, 4);
  }
  context.fillStyle = 'rgba(70, 50, 30, 0.5)';
  for (const band of [0.045, 0.49, 0.965]) context.fillRect(0, height * band, width, 7);
  context.fillStyle = 'rgba(255, 238, 205, 0.45)';
  for (const band of [0.035, 0.48, 0.955]) context.fillRect(0, height * band, width, 5);
  for (const x of [0, width * 0.89]) {
    const shade = context.createLinearGradient(x, 0, x + width * 0.11, 0);
    shade.addColorStop(0, '#dfc497');
    shade.addColorStop(1, '#8b6d45');
    context.fillStyle = shade;
    context.fillRect(x, 0, width * 0.11, height);
  }
};

const drawClock: Draw = (context, size) => {
  const middle = size / 2;
  context.fillStyle = '#c9a24c';
  context.fillRect(0, 0, size, size);
  context.fillStyle = '#fff6dc';
  context.beginPath();
  context.arc(middle, middle, size * 0.45, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = '#1d2a4a';
  context.lineWidth = size * 0.02;
  for (const radius of [0.45, 0.32]) {
    context.beginPath();
    context.arc(middle, middle, size * radius, 0, Math.PI * 2);
    context.stroke();
  }
  const spoke = (turn: number, from: number, to: number, width: number) => {
    context.lineWidth = size * width;
    context.beginPath();
    context.moveTo(middle + Math.sin(turn) * size * from, middle - Math.cos(turn) * size * from);
    context.lineTo(middle + Math.sin(turn) * size * to, middle - Math.cos(turn) * size * to);
    context.stroke();
  };
  for (let hour = 0; hour < 12; hour += 1) spoke((hour / 12) * Math.PI * 2, 0.34, 0.43, 0.028);
  // Just after six, at first light.
  spoke(Math.PI * 1.02, -0.04, 0.24, 0.036);
  spoke(Math.PI * 0.22, -0.06, 0.4, 0.024);
};

const drawPanelling: Draw = (context, width, height) => {
  context.fillStyle = '#4d3422';
  context.fillRect(0, 0, width, height);
  for (let grain = 0; grain < 120; grain += 1) {
    context.fillStyle = `rgba(${noise(grain) > 0.5 ? '30, 16, 6' : '170, 116, 66'}, 0.12)`;
    context.fillRect(noise(grain + 4) * width, 0, 1.5, height);
  }
  context.fillStyle = '#33200f';
  context.beginPath();
  arch(context, width * 0.14, height * 0.93, width * 0.72, height * 0.84, -1);
  context.fill();
  context.fillStyle = '#5a3e28';
  context.beginPath();
  arch(context, width * 0.21, height * 0.9, width * 0.58, height * 0.77, -1);
  context.fill();
};

const box = (width: number, height: number, depth: number, x: number, y: number, z: number) =>
  new BoxGeometry(width, height, depth).translate(x, y, z);

/** Tiles a box's texture by real size, so stone bays keep their proportions. */
function tile(geometry: BufferGeometry, wide: number, tall: number): BufferGeometry {
  const place = geometry.getAttribute('position');
  const facing = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  for (let corner = 0; corner < place.count; corner += 1) {
    const across = Math.abs(facing.getX(corner)) > 0.5 ? place.getZ(corner) : place.getX(corner);
    uv.setXY(corner, across / wide, place.getY(corner) / tall);
  }
  return geometry;
}

function createPalace(): { view: Group; leaves: Group[] } {
  const view = new Group();
  const stone = new MeshLambertMaterial({ map: paint(256, 512, drawBay, [1, 1]) });
  const plain = new MeshLambertMaterial({ color: 0xcaa978 });
  const slate = new MeshLambertMaterial({ color: 0x4b4d57 });
  const gold = new MeshLambertMaterial({ color: 0xd8a848, emissive: 0x4a3208 });

  const walls: BufferGeometry[] = [];
  const trim: BufferGeometry[] = [];
  const roofs: BufferGeometry[] = [];
  const spires: BufferGeometry[] = [];
  const pinnacle = (x: number, y: number, z: number, size: number) => {
    trim.push(box(size * 0.5, size * 1.4, size * 0.5, x, y + size * 0.7, z));
    trim.push(new ConeGeometry(size * 0.42, size * 2, 4).rotateY(Math.PI / 4).translate(x, y + size * 2.4, z).toNonIndexed());
  };
  const tower = (x: number, z: number, width: number, height: number, turret: number) => {
    walls.push(tile(box(width, height, width, x, height / 2, z), width / Math.max(1, Math.round(width / 6)), 17));
    for (const cornerX of [-1, 1]) {
      for (const cornerZ of [-1, 1]) {
        const atX = x + (cornerX * width) / 2;
        const atZ = z + (cornerZ * width) / 2;
        trim.push(new CylinderGeometry(turret, turret, height + turret * 3, 8).translate(atX, (height + turret * 3) / 2, atZ).toNonIndexed());
        roofs.push(new ConeGeometry(turret * 1.15, turret * 5, 8).translate(atX, height + turret * 5.5, atZ).toNonIndexed());
      }
    }
  };

  // Long front, broken by the entrance so the way in is a real opening.
  const half = DOOR.width / 2;
  for (const side of [-1, 1]) {
    walls.push(tile(box(104, 24, 30, side * (half + 8 + 52), 12, -15), 6.5, 24));
    for (let bay = 0; bay <= 16; bay += 1) pinnacle(side * (half + 8 + bay * 6.5), 24, 0.2, 2);
    roofs.push(
      new CylinderGeometry(1, 13, 11, 4, 1).rotateY(Math.PI / 4).scale(5.6, 1, 1).translate(side * (half + 60), 29.5, -15).toNonIndexed(),
    );
    walls.push(tile(box(8, 36, 24, side * (half + 4), 18, -11), 4, 18));
    trim.push(new CylinderGeometry(1.5, 1.5, 44, 8).translate(side * (half + 8), 22, 1.4).toNonIndexed());
    roofs.push(new ConeGeometry(1.8, 9, 8).translate(side * (half + 8), 48.5, 1.4).toNonIndexed());
  }
  walls.push(tile(box(DOOR.width + 1, 24, 24, 0, 24, -11), DOOR.width + 1, 24));
  for (const x of [-9, -4.5, 0, 4.5, 9]) pinnacle(x, 36, 0.8, 2.2);

  // Clock tower on the left, the great square tower on the right, as from Parliament Square.
  tower(-118, -6, 13, 58, 1.1);
  walls.push(tile(box(15, 13, 15, -118, 64, -6), 15, 13));
  roofs.push(new CylinderGeometry(4.6, 10.6, 10, 4).rotateY(Math.PI / 4).translate(-118, 75.5, -6).toNonIndexed());
  trim.push(box(7, 5, 7, -118, 82.5, -6));
  roofs.push(new ConeGeometry(5, 17, 4).rotateY(Math.PI / 4).translate(-118, 93.5, -6).toNonIndexed());
  tower(118, -12, 24, 92, 2.6);
  spires.push(new CylinderGeometry(0.18, 0.18, 26, 6).translate(118, 105, -12).toNonIndexed());
  // The spire over the middle of the building.
  trim.push(new CylinderGeometry(8, 9, 40, 8).translate(0, 40, -46).toNonIndexed());
  roofs.push(new ConeGeometry(8.4, 38, 8).translate(0, 79, -46).toNonIndexed());

  const clock = new MeshBasicMaterial({ map: paint(512, 512, drawClock) });
  for (const [x, z, turn] of [[-118, 1.62, 0], [-110.38, -6, Math.PI / 2]] as const) {
    const dial = new Mesh(new PlaneGeometry(10.4, 10.4), clock);
    dial.position.set(x, 64, z);
    dial.rotation.y = turn;
    view.add(dial);
  }

  // Carved surround with a pointed arch, and two doors that swing inwards.
  const surround = new Shape();
  surround.moveTo(-half - 2.4, 0).lineTo(-half - 2.4, DOOR.height + 4).lineTo(half + 2.4, DOOR.height + 4).lineTo(half + 2.4, 0);
  const opening = new Shape();
  arch(opening, -half, 0, DOOR.width, DOOR.height, 1);
  surround.holes.push(opening);
  for (let step = 0; step < 3; step += 1) {
    trim.push(new ExtrudeGeometry(surround, { depth: 0.7, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.18, curveSegments: 14 })
      .scale(1 + step * 0.06, 1 + step * 0.035, 1).translate(0, 0, 0.3 + step * 0.85));
  }
  const oak = new MeshLambertMaterial({ map: paint(256, 512, (context, width, height) => {
    context.fillStyle = '#5a3a20';
    context.fillRect(0, 0, width, height);
    for (let plank = 0; plank < 6; plank += 1) {
      context.fillStyle = plank % 2 ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 210, 150, 0.07)';
      context.fillRect((plank * width) / 6, 0, width / 6 - 3, height);
    }
    context.fillStyle = '#1f1a17';
    for (const y of [0.22, 0.52, 0.82]) context.fillRect(0, height * y, width * 0.86, 16);
    for (let stud = 0; stud < 48; stud += 1) {
      context.beginPath();
      context.arc(20 + (stud % 6) * 43, 30 + Math.floor(stud / 6) * 62, 5, 0, Math.PI * 2);
      context.fill();
    }
  }), side: DoubleSide });
  const leaves = [-1, 1].map((side) => {
    const shape = new Shape();
    const spring = DOOR.height - DOOR.width * 0.8;
    shape.moveTo(0, 0).lineTo(0, spring);
    shape.quadraticCurveTo(-side * DOOR.width * 0.06, spring + DOOR.width * 0.55, -side * half, DOOR.height);
    shape.lineTo(-side * half, 0);
    const geometry = new ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: false, curveSegments: 14 });
    const place = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let corner = 0; corner < place.count; corner += 1) {
      uv.setXY(corner, Math.abs(place.getX(corner)) / half, place.getY(corner) / DOOR.height);
    }
    const hinge = new Group();
    hinge.position.set(side * half, 0, 0);
    hinge.add(new Mesh(geometry, oak));
    view.add(hinge);
    return hinge;
  });

  const flat = (list: BufferGeometry[]) =>
    mergeGeometries(list.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry)));
  view.add(new Mesh(flat(walls), stone), new Mesh(flat(trim), plain), new Mesh(flat(roofs), slate), new Mesh(flat(spires), gold));

  const lawn = new Mesh(new PlaneGeometry(1400, 900), new MeshLambertMaterial({ color: 0x59634b }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(0, -0.05, 420);
  const path = new Mesh(new PlaneGeometry(15, 420), new MeshLambertMaterial({ color: 0xa8967c }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0, 210);
  view.add(lawn, path);
  return { view, leaves };
}

/** Places on a seated MP where a feather can rest, in metres: across the body, up, and forward. */
const RESTS: { share: number; across: number; spread: number; up: number; forward: number; reach: number }[] = [
  { share: 0.03, across: 0, spread: 0.07, up: 1.53, forward: -0.02, reach: 0.08 }, // Crown of the head.
  { share: 0.25, across: 0.25, spread: 0.07, up: 1.14, forward: 0, reach: 0.1 }, // Shoulders.
  { share: 0.38, across: 0.3, spread: 0.05, up: 0.9, forward: 0.12, reach: 0.12 }, // Arms.
  { share: 0.8, across: 0.12, spread: 0.12, up: 0.72, forward: 0.34, reach: 0.22 }, // Lap.
  { share: 1, across: 0.14, spread: 0.16, up: 0.06, forward: 0.7, reach: 0.16 }, // At their feet.
];

type Seat = { x: number; y: number; z: number; side: 1 | -1; lands: number };

function createSeats(): Seat[] {
  const seats: Seat[] = [];
  for (const side of [-1, 1] as const) {
    for (let row = 0; row < BENCH_ROWS; row += 1) {
      for (let place = 0; place < BENCH_SEATS; place += 1) {
        seats.push({
          side, lands: 0,
          x: side * (5.2 + row * 1.7),
          y: row * 0.62,
          z: CHAMBER.near - 6 - place * 0.86 + noise(seats.length) * 0.12,
        });
      }
    }
    for (let place = 0; place < 75; place += 1) {
      const row = place % 2;
      seats.push({
        side, lands: 0,
        x: side * (13.1 + row * 1.35), y: 6.6 + row * 0.75, z: CHAMBER.near - 5.4 - Math.floor(place / 2) * 1.18,
      });
    }
  }
  return seats;
}

function createChamber(seats: Seat[]) {
  const view = new Group();
  const wood = new MeshLambertMaterial({ map: paint(256, 512, drawPanelling, [1, 1]) });
  const oak = new MeshLambertMaterial({ color: 0x4e3521 });
  const leather = new MeshLambertMaterial({ color: 0x1f4f35 });
  const stone = new MeshLambertMaterial({ color: 0xb99b70 });
  const carpet = new MeshLambertMaterial({ color: 0x34503f });
  const length = CHAMBER.near - CHAMBER.far;
  const middle = (CHAMBER.near + CHAMBER.far) / 2;

  const panels: BufferGeometry[] = [];
  const timber: BufferGeometry[] = [];
  const green: BufferGeometry[] = [];
  const masonry: BufferGeometry[] = [];

  // Entrance hall: ribbed arches leading to the chamber.
  masonry.push(box(0.6, 15, -HALL_END, -4.6, 7.5, HALL_END / 2), box(0.6, 15, -HALL_END, 4.6, 7.5, HALL_END / 2));
  masonry.push(box(10, 0.6, -HALL_END, 0, 15, HALL_END / 2));
  const rib = new Shape();
  rib.moveTo(-4.4, 0).lineTo(-4.4, 14.8).lineTo(4.4, 14.8).lineTo(4.4, 0);
  const gap = new Shape();
  arch(gap, -3.8, 0, 7.6, 13.6, 1);
  rib.holes.push(gap);
  for (let step = 0; step < 6; step += 1) {
    masonry.push(new ExtrudeGeometry(rib, { depth: 0.7, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -3 - step * 4.4));
  }

  // Chamber walls. The near wall leaves room for the hall.
  for (const side of [-1, 1]) {
    panels.push(tile(box(0.5, CHAMBER.height, length, side * CHAMBER.half, CHAMBER.height / 2, middle), 2.4, 5.6));
    panels.push(tile(box(CHAMBER.half - 4.4, CHAMBER.height, 0.5, side * (4.4 + (CHAMBER.half - 4.4) / 2), CHAMBER.height / 2, CHAMBER.near), 2.4, 5.6));
    // Galleries.
    timber.push(box(4.2, 0.35, length - 4, side * 13.9, 6.3, middle));
    panels.push(tile(box(0.25, 1.5, length - 4, side * 11.9, 6.6, middle), 1.2, 1.6));
    for (let post = 0; post < 9; post += 1) timber.push(box(0.3, 6.2, 0.3, side * 12.1, 3.1, CHAMBER.near - 5 - post * 5.5));
  }
  panels.push(tile(box(CHAMBER.half * 2, CHAMBER.height, 0.5, 0, CHAMBER.height / 2, CHAMBER.far), 2.4, 5.6));
  for (let beam = 0; beam < 10; beam += 1) timber.push(box(CHAMBER.half * 2, 0.8, 0.5, 0, CHAMBER.height - 0.4, CHAMBER.near - 3 - beam * 5.4));
  for (const x of [-9, -3, 3, 9]) timber.push(box(0.4, 0.5, length, x, CHAMBER.height - 0.3, middle));

  // Green benches, rising in rows.
  const benchLength = BENCH_SEATS * 0.86 + 0.8;
  const benchMiddle = CHAMBER.near - 6 - (BENCH_SEATS * 0.86) / 2 + 0.4;
  for (const side of [-1, 1]) {
    for (let row = 0; row < BENCH_ROWS; row += 1) {
      const x = side * (5.35 + row * 1.7);
      const y = row * 0.62;
      timber.push(box(1.7, y + 0.1, benchLength, x, y / 2, benchMiddle));
      green.push(box(0.8, 0.26, benchLength, x, y + 0.42, benchMiddle));
      green.push(box(0.2, 0.85, benchLength, x + side * 0.46, y + 0.86, benchMiddle));
      timber.push(box(0.26, 0.09, benchLength, x + side * 0.46, y + 1.32, benchMiddle));
    }
  }
  // Table of the House and the Speaker's chair.
  timber.push(box(2.3, 0.9, 6, 0, 0.45, -64));
  green.push(box(2.1, 0.05, 5.8, 0, 0.94, -64));
  timber.push(box(3, 0.8, 2.6, 0, 0.4, -74), box(2.4, 5.6, 0.4, 0, 3.6, -75.2));
  for (const x of [-1.15, 1.15]) timber.push(box(0.24, 5.2, 0.24, x, 3.4, -73));
  timber.push(box(3.2, 0.5, 2.9, 0, 6.2, -74.1), new ConeGeometry(1.5, 1.8, 4).rotateY(Math.PI / 4).translate(0, 7.3, -74.1));
  green.push(box(1.5, 0.3, 1.2, 0, 1.6, -74.2), box(1.5, 1.8, 0.2, 0, 2.6, -74.9));

  const flat = (list: BufferGeometry[]) =>
    mergeGeometries(list.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry)));
  view.add(new Mesh(flat(panels), wood), new Mesh(flat(timber), oak), new Mesh(flat(green), leather), new Mesh(flat(masonry), stone));
  const mace = new Mesh(new CylinderGeometry(0.06, 0.09, 1.7, 8), new MeshLambertMaterial({ color: 0xe0b04a, emissive: 0x5a3c08 }));
  mace.rotation.z = Math.PI / 2;
  mace.position.set(0, 1.1, -61.4);
  const floor = new Mesh(new PlaneGeometry(CHAMBER.half * 2, length), carpet);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.02, middle);
  const flags = new Mesh(new PlaneGeometry(9.4, -HALL_END), new MeshLambertMaterial({ map: paint(256, 256, (context, size) => {
    context.fillStyle = '#c9b48f';
    context.fillRect(0, 0, size, size);
    context.fillStyle = '#7d5b3c';
    for (const [x, y] of [[0, 0], [1, 1]]) context.fillRect((x * size) / 2, (y * size) / 2, size / 2, size / 2);
  }, [4, 11]) }));
  flags.rotation.x = -Math.PI / 2;
  flags.position.set(0, 0.03, HALL_END / 2);
  const ceiling = new Mesh(new PlaneGeometry(CHAMBER.half * 2, length), new MeshLambertMaterial({ color: 0x3a281a }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CHAMBER.height, middle);
  // Tall windows, glowing with the same dawn.
  const glass = new MeshBasicMaterial({ map: paint(128, 256, (context, width, height) => {
    context.fillStyle = '#4a2d16';
    context.fillRect(0, 0, width, height);
    const dawn = context.createLinearGradient(0, 0, 0, height);
    dawn.addColorStop(0, '#dfe8f5');
    dawn.addColorStop(1, '#ffd9ac');
    context.fillStyle = dawn;
    for (let light = 0; light < 3; light += 1) {
      context.beginPath();
      arch(context, 10 + light * 38, height - 8, 32, height - 18, -1);
      context.fill();
    }
  }) });
  for (const side of [-1, 1]) {
    for (let bay = 0; bay < 9; bay += 1) {
      const pane = new Mesh(new PlaneGeometry(3.4, 5.6), glass);
      pane.position.set(side * (CHAMBER.half - 0.3), 12.4, CHAMBER.near - 5 - bay * 5.5);
      pane.rotation.y = -side * (Math.PI / 2);
      view.add(pane);
    }
  }
  view.add(mace, floor, flags, ceiling);

  // MPs: simple seated figures in many colours, none of them a real person.
  const suits = [0x1c212c, 0x23262e, 0x2b2f38, 0x1d2739, 0x31363f, 0x272b36, 0x37322e, 0x3f444d, 0x202c40, 0x4a3035, 0x31443f, 0x42394a, 0x5b3634, 0x34475c];
  const skins = [0xf0c8a6, 0xe2b08a, 0xc98f66, 0xa56b45, 0x7a4b30, 0x54331f];
  const hairs = [0x17110f, 0x231813, 0x33221a, 0x4a3122, 0x5e4630, 0x7b6a58, 0x8f8a84, 0x5a3320];
  const pick = (colours: number[], seed: number) => new Color(colours[Math.floor(noise(seed) * colours.length) % colours.length]);
  const torso = mergeGeometries([
    new CapsuleGeometry(0.235, 0.36, 4, 12).scale(1, 1, 0.78).translate(0, 0.86, 0),
    new CapsuleGeometry(0.1, 0.46, 3, 8).rotateX(0.35).translate(-0.29, 0.82, 0.09),
    new CapsuleGeometry(0.1, 0.46, 3, 8).rotateX(0.35).translate(0.29, 0.82, 0.09),
  ]);
  const lap = mergeGeometries([
    ...[-0.12, 0.12].flatMap((x) => [
      new CapsuleGeometry(0.105, 0.4, 3, 8).rotateX(Math.PI / 2).translate(x, 0.6, 0.26),
      new CapsuleGeometry(0.085, 0.4, 3, 8).translate(x, 0.3, 0.52),
    ]),
  ]);
  const crown = new SphereGeometry(0.152, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.42).translate(0, 0.02, -0.012);
  const skull = mergeGeometries([
    new SphereGeometry(0.14, 14, 11).scale(0.92, 1.14, 1),
    new CylinderGeometry(0.055, 0.065, 0.16, 8).translate(0, -0.17, -0.01),
    new SphereGeometry(0.022, 6, 5).translate(0, -0.015, 0.142),
  ]);
  const cloth = new MeshLambertMaterial();
  const bodies = new InstancedMesh(torso, cloth, MP_COUNT);
  const laps = new InstancedMesh(lap, cloth, MP_COUNT);
  const heads = new InstancedMesh(skull, new MeshLambertMaterial(), MP_COUNT);
  const hair = new InstancedMesh(crown, new MeshLambertMaterial(), MP_COUNT);
  const people = [bodies, laps, heads, hair];
  const placer = new Object3D();
  seats.forEach((seat, index) => {
    const height = 0.94 + noise(index + 100) * 0.13;
    placer.position.set(seat.x, seat.y, seat.z);
    placer.rotation.set(0, -seat.side * (Math.PI / 2) + (noise(index + 50) - 0.5) * 0.4, 0);
    placer.scale.set(0.95 + noise(index + 150) * 0.14, height, 0.98);
    placer.updateMatrix();
    bodies.setMatrixAt(index, placer.matrix);
    laps.setMatrixAt(index, placer.matrix);
    const suit = pick(suits, index + 200);
    bodies.setColorAt(index, suit);
    laps.setColorAt(index, suit.clone().multiplyScalar(0.72));
    heads.setColorAt(index, pick(skins, index + 300));
    hair.setColorAt(index, pick(hairs, index + 400));
  });
  for (const mesh of people) {
    mesh.frustumCulled = false;
    view.add(mesh);
  }

  return {
    view,
    /** Heads turn to follow her in, then bow to the feathers as they land. */
    look(arriving: number, giving: number) {
      placer.scale.setScalar(1);
      seats.forEach((seat, index) => {
        const height = 0.94 + noise(index + 100) * 0.13;
        const notice = smooth(clamp(arriving * 1.8 - noise(index + 500) * 0.8, 0, 1));
        const read = smooth(clamp((giving - seat.lands) / 0.09, 0, 1));
        placer.position.set(seat.x, seat.y + 1.36 * height, seat.z);
        // Towards the door she comes through, then down at what is in front of them.
        const forward = -seat.side * (Math.PI / 2);
        placer.rotation.set(read * 0.62, forward + seat.side * notice * 0.75 * (1 - read), 0, 'YXZ');
        placer.updateMatrix();
        heads.setMatrixAt(index, placer.matrix);
        hair.setMatrixAt(index, placer.matrix);
      });
      heads.instanceMatrix.needsUpdate = true;
      hair.instanceMatrix.needsUpdate = true;
    },
  };
}

type Screen = { width: number; height: number; ratio: number };

export type Landing = { x: number; y: number; size: number };

export function createWestminster(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new Scene();
  const haze = new Fog(HORIZON, 120, 620);
  scene.fog = haze;
  const sun = new DirectionalLight(0xffd9ae, 2.6);
  sun.position.set(-120, 90, 160);
  const sky = new HemisphereLight(0xb9cdf0, 0x7a6248, 1.25);
  const chamberLight = new AmbientLight(0xfff0dc, 0);
  scene.add(sun, sky, chamberLight);
  const lamps = [-34, -52, -70].map((z) => {
    const lamp = new PointLight(0xffe2bb, 0, 46, 1.4);
    lamp.position.set(0, 11.5, z);
    scene.add(lamp);
    return lamp;
  });
  const seats = createSeats();
  // Feathers reach the nearest benches first, then travel down the chamber.
  seats.forEach((seat, index) => {
    seat.lands = 0.36 + ((CHAMBER.near - seat.z) / 50) * 0.36 + noise(index + 700) * 0.1;
  });
  const palace = createPalace();
  const chamber = createChamber(seats);
  scene.add(palace.view, chamber.view);
  const camera = new PerspectiveCamera(42, 1, 0.3, 1400);
  const route = new CatmullRomCurve3([
    new Vector3(0, 92, 520), new Vector3(0, 66, 330), new Vector3(0, 30, 150), new Vector3(0, 9, 42), new Vector3(0, 6.2, 14),
    new Vector3(0, 6, -4), new Vector3(0, 6, -16), new Vector3(0, 6.9, HALL_END - 0.6),
  ]);
  const aims = new CatmullRomCurve3([
    new Vector3(0, 66, 0), new Vector3(0, 48, 0), new Vector3(0, 24, 0), new Vector3(0, 9, 0), new Vector3(0, 6.4, -10),
    new Vector3(0, 5.8, -24), new Vector3(0, 5, -42), new Vector3(0, 2.2, -56),
  ]);
  const eye = new Vector3();
  const aimAt = new Vector3();
  const spot = new Vector3();
  const edge = new Vector3();
  let size = '';
  let lastLook = '';

  /** Moves the camera along the route. Landing places depend on it, so it must come first. */
  function travel(approach: number, enter: number, view: Screen) {
    const key = `${view.width}|${view.height}|${view.ratio}`;
    if (key !== size) {
      size = key;
      renderer.setPixelRatio(view.ratio);
      renderer.setSize(view.width, view.height, false);
      camera.aspect = view.width / view.height;
    }
    const along = mix(approach * 0.5, 1, enter);
    route.getPoint(along, eye);
    aims.getPoint(along, aimAt);
    camera.position.copy(eye);
    camera.lookAt(aimAt);
    // Keep both sides in view on tall, narrow screens.
    const across = mix(46, 62, smooth(enter));
    const tall = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(across / 2)) / camera.aspect));
    camera.fov = clamp(tall, 34, 82);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  return {
    travel,
    /** `approach` 0 to 1 flies up to the doors, `enter` 0 to 1 goes through them into the chamber. */
    draw(approach: number, enter: number, giving: number, view: Screen) {
      travel(approach, enter, view);

      const open = smooth(clamp(enter / 0.38, 0, 1));
      palace.leaves[0].rotation.y = open * 1.75;
      palace.leaves[1].rotation.y = -open * 1.75;
      const inside = smooth(clamp((enter - 0.3) / 0.35, 0, 1));
      sun.intensity = 2.6 * (1 - inside);
      sky.intensity = mix(1.25, 0.75, inside);
      chamberLight.intensity = mix(0.25, 0.85, inside);
      for (const lamp of lamps) lamp.intensity = mix(50, 88, inside);
      haze.near = mix(120, 60, inside);
      palace.view.visible = enter < 0.8;
      chamber.view.visible = enter > 0;

      const looking = `${enter.toFixed(3)}|${giving.toFixed(3)}`;
      if (looking !== lastLook && enter > 0) chamber.look(smooth(clamp((enter - 0.5) / 0.5, 0, 1)), giving);
      lastLook = looking;
      renderer.render(scene, camera);
    },
    /** When each child's feather lands, and which MP it lands on. */
    landsAt: (feather: number) => seats[feather % MP_COUNT].lands,
    /** Where on screen a feather comes to rest, in pixels, and the size of one metre there. */
    landing(feather: number, view: { width: number; height: number }, into: Landing) {
      const seat = seats[feather % MP_COUNT];
      const chosen = noise(feather + 31);
      const rest = RESTS.find(({ share }) => chosen < share) ?? RESTS[RESTS.length - 1];
      const height = 0.94 + noise((feather % MP_COUNT) + 100) * 0.13;
      const hand = noise(feather + 11) < 0.5 ? -1 : 1;
      const across = hand * rest.across + (noise(feather + 17) - 0.5) * 2 * rest.spread;
      const forward = rest.forward + (noise(feather + 23) - 0.5) * 2 * rest.reach;
      spot.set(seat.x - seat.side * forward, seat.y + rest.up * height, seat.z + across);
      edge.copy(spot).setX(spot.x + 1).project(camera);
      spot.project(camera);
      into.x = (spot.x * 0.5 + 0.5) * view.width;
      into.y = (0.5 - spot.y * 0.5) * view.height;
      into.size = Math.abs(edge.x - spot.x) * 0.5 * view.width;
    },
    destroy() {
      scene.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.geometry.dispose();
        const materials: Material[] = Array.isArray(part.material) ? part.material : [part.material];
        for (const material of materials) {
          if (material instanceof MeshLambertMaterial || material instanceof MeshBasicMaterial) material.map?.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
