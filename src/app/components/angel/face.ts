import {
  BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Object3D, SphereGeometry, TubeGeometry, Vector3,
} from 'three';

/** Where the head bone rests, so parts can be placed in model space. */
const HEAD_BONE = new Vector3(0, 7.25, -0.04);
const EYE = { x: 0.15, y: 7.695, z: 0.272, radius: 0.082 };
const SKIN = 0xb87854;
const TEARS = 5;

const curve = (points: [number, number, number][]) =>
  new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z).sub(HEAD_BONE)));

/** Eyes that open, close and look; brows that lift; tears; and a crown of olive leaves. */
export function createFace() {
  const view = new Group();
  const white = new MeshPhysicalMaterial({ color: 0xf2ebe2, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  const iris = new MeshPhysicalMaterial({ color: 0x4a2a17, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 });
  const pupil = new MeshPhysicalMaterial({ color: 0x0b0706, roughness: 0.2, clearcoat: 1 });
  const lidSkin = new MeshStandardMaterial({ color: 0xa3664a, roughness: 0.6, side: DoubleSide });
  const lowerSkin = new MeshStandardMaterial({ color: SKIN, roughness: 0.6, side: DoubleSide });
  const dark = new MeshStandardMaterial({ color: 0x1b0f0c, roughness: 0.7 });

  const eyes = [-1, 1].map((side) => {
    const socket = new Group();
    socket.position.set(EYE.x * side, EYE.y, EYE.z).sub(HEAD_BONE);
    const gaze = new Group();
    const cap = (radius: number, angle: number, material: MeshPhysicalMaterial) => {
      const mesh = new Mesh(new SphereGeometry(radius, 28, 10, 0, Math.PI * 2, 0, angle), material);
      mesh.rotation.x = Math.PI / 2;
      return mesh;
    };
    gaze.add(new Mesh(new SphereGeometry(EYE.radius, 28, 20), white));
    gaze.add(cap(EYE.radius + 0.0012, 0.46, iris), cap(EYE.radius + 0.002, 0.2, pupil));
    const lid = (upper: boolean) => {
      const group = new Group();
      const shell = new Mesh(
        new SphereGeometry(EYE.radius + 0.007, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        upper ? lidSkin : lowerSkin,
      );
      if (!upper) shell.rotation.x = Math.PI;
      group.add(shell);
      const edge = Array.from({ length: 13 }, (_, step) => {
        const turn = (step / 12) * Math.PI;
        const radius = EYE.radius + (upper ? 0.012 : 0.007);
        return new Vector3(Math.cos(turn) * radius, 0, Math.sin(turn) * radius);
      });
      group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(edge), 24, upper ? 0.0085 : 0.003, 6), dark));
      return group;
    };
    const upper = lid(true);
    const lower = lid(false);
    lower.rotation.x = 0.36;
    socket.add(gaze, upper, lower);
    // The outer corners sit a little higher.
    socket.rotation.z = side * 0.1;
    view.add(socket);
    return { gaze, upper, lower };
  });

  const brows = [-1, 1].map((side) => {
    const path = curve([
      [side * 0.056, 7.822, 0.41], [side * 0.11, 7.84, 0.402], [side * 0.176, 7.844, 0.37], [side * 0.25, 7.806, 0.285],
    ]);
    const geometry = new TubeGeometry(path, 20, 0.0142, 7);
    const place = geometry.getAttribute('position');
    const middle = new Vector3();
    for (let ring = 0; ring <= 20; ring += 1) {
      path.getPointAt(ring / 20, middle);
      const thin = Math.min(1, 0.55 + ring / 8) * Math.pow(1 - ring / 21, 0.55);
      for (let corner = 0; corner <= 7; corner += 1) {
        const index = ring * 8 + corner;
        place.setXYZ(
          index,
          middle.x + (place.getX(index) - middle.x) * thin,
          middle.y + (place.getY(index) - middle.y) * thin,
          middle.z + (place.getZ(index) - middle.z) * thin * 0.55,
        );
      }
    }
    geometry.computeVertexNormals();
    const pivot = new Group();
    const mesh = new Mesh(geometry, dark);
    const anchor = path.getPointAt(0.5);
    mesh.position.copy(anchor).negate();
    pivot.position.copy(anchor);
    pivot.add(mesh);
    view.add(pivot);
    return { side, pivot, rest: anchor.clone() };
  });

  // Tears run down the cheek, then fall.
  const water = new MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.62, clearcoat: 1, envMapIntensity: 3,
  });
  const cheeks = [-1, 1].map((side) => {
    const path = curve([
      [side * 0.15, 7.64, 0.36], [side * 0.17, 7.57, 0.352], [side * 0.165, 7.47, 0.352], [side * 0.135, 7.34, 0.338], [side * 0.08, 7.235, 0.345],
    ]);
    const wet = new Mesh(new TubeGeometry(path, 26, 0.0055, 5), water);
    view.add(wet);
    return { path, wet };
  });
  const drops = Array.from({ length: TEARS }, () => {
    const drop = new Mesh(new SphereGeometry(0.0135, 12, 10), water);
    view.add(drop);
    return drop;
  });

  // Olive crown.
  const leaf = new BufferGeometry();
  leaf.setAttribute('position', new Float32BufferAttribute([
    0, 0, 0, 0.032, 0.07, 0.008, 0, 0.075, -0.004, -0.032, 0.07, 0.008, 0.026, 0.14, 0.006, 0, 0.145, -0.004, -0.026, 0.14, 0.006, 0, 0.215, 0.012,
  ], 3));
  leaf.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 4, 7, 5, 5, 7, 6]);
  leaf.computeVertexNormals();
  const leaves = 58;
  const ring = (turn: number, lift: number, grow = 1) =>
    new Vector3(Math.sin(turn) * 0.385 * grow, 8.03 + lift + Math.cos(turn) * 0.03, -0.075 + Math.cos(turn) * 0.435 * grow).sub(HEAD_BONE);
  const placer = new Object3D();
  const crown = [0x71835a, 0x93a478].map((colour, layer) => {
    const mesh = new InstancedMesh(leaf, new MeshStandardMaterial({ color: colour, roughness: 0.55, side: DoubleSide }), leaves);
    for (let index = 0; index < leaves; index += 1) {
      // Leaves point from the back of the head towards the front on both sides.
      const side = index % 2 === 0 ? 1 : -1;
      const turn = side * (0.06 + (Math.floor(index / 2) / (leaves / 2)) * 3.05);
      placer.position.copy(ring(turn, 0));
      const spread = (layer === 0 ? 0.6 : -0.12) + Math.sin(index * 2.7) * 0.2;
      const ahead = ring(turn - side * 0.3, spread * 0.17, 1.1);
      const up = placer.position.clone().setY(0).normalize();
      const direction = ahead.sub(placer.position).normalize();
      placer.up.copy(up);
      placer.lookAt(view.localToWorld(placer.position.clone().add(direction)));
      placer.rotateX(Math.PI / 2);
      placer.scale.setScalar(0.82 + Math.sin(index * 5.1) * 0.14);
      placer.updateMatrix();
      mesh.setMatrixAt(index, placer.matrix);
    }
    mesh.castShadow = true;
    view.add(mesh);
    return mesh;
  });
  const twigPath = new CatmullRomCurve3(Array.from({ length: 24 }, (_, step) => ring((step / 24) * Math.PI * 2, 0)), true);
  view.add(new Mesh(new TubeGeometry(twigPath, 60, 0.011, 6, true), new MeshStandardMaterial({ color: 0x5b4630, roughness: 0.8 })));

  const spot = new Vector3();
  return {
    view,
    crown,
    /** `sorrow` 0 to 1 closes her eyes and brings tears. `gaze` turns her eyes, in radians: across, then down. */
    express(sorrow: number, mood: { grief: number; anger: number }, look: { across: number; down: number }, seconds: number, still: boolean, downwards: Vector3) {
      const blink = still ? 0 : Math.max(0, 1 - Math.abs((seconds % 4.7) - 0.09) / 0.09);
      const closed = Math.max(blink, Math.min(1, sorrow * 1.5));
      const crying = Math.max(sorrow, mood.grief);
      for (const { gaze, upper, lower } of eyes) {
        gaze.rotation.x = sorrow * 0.4 + look.down;
        gaze.rotation.y = look.across + (still ? 0 : Math.sin(seconds * 0.43) * 0.05);
        upper.rotation.x = -0.36 + closed * 0.72 + look.down * 0.55 * (1 - closed);
        lower.rotation.x = 0.36 - closed * 0.06;
      }
      for (const { side, pivot, rest } of brows) {
        pivot.position.copy(rest);
        pivot.position.y += crying * 0.008 - mood.anger * 0.016;
        pivot.rotation.z = side * -(crying * 0.26 - mood.anger * 0.42 - 0.05);
      }
      water.opacity = 0.62 * crying;
      for (const { wet } of cheeks) wet.visible = crying > 0.02;
      drops.forEach((drop, index) => {
        drop.visible = crying > 0.02;
        const cycle = ((still ? 1.1 : seconds) / 4.2 + index / TEARS) % 1;
        const run = Math.min(1, cycle / 0.62);
        const fall = Math.max(0, (cycle - 0.62) / 0.38);
        cheeks[index % 2].path.getPointAt(run * run, spot);
        spot.addScaledVector(downwards, fall * fall * 1.5);
        drop.position.copy(spot);
        drop.scale.set(0.8 + run * 0.35, (0.8 + run * 0.35) * (1.25 + fall * 0.5), 0.8 + run * 0.35);
      });
    },
  };
}
