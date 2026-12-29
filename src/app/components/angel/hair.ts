import {
  BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshPhysicalMaterial, SRGBColorSpace, Vector3, type Matrix4,
} from 'three';
import { drift, hold, pushOut, type Air, type Capsule } from './cloth';
import { noise } from './wingLayout';

const LOCKS = 120;
const NODES = 15;
const SIDES = 7;
const HEAD = new Vector3(0, 7.8, -0.08);

type Lock = { root: Vector3; out: Vector3; link: number; width: number; wave: number; seed: number };

/** Roots cover the scalp behind a centre parting, denser at the crown and temples. */
function plantLocks(): Lock[] {
  return Array.from({ length: LOCKS }, (_, index) => {
    const side = index % 2 === 0 ? 1 : -1;
    const row = (Math.floor(index / 2) + 0.5) / (LOCKS / 2);
    // From the parting at the front, round over the crown, to the nape.
    const back = 0.12 + ((row * 7.3) % 1) * 1.7;
    const down = 0.06 + Math.pow(noise(index + 3), 1.15) * 1.42;
    const x = Math.sin(down) * side;
    const y = Math.cos(down) * Math.cos(back);
    const z = -Math.cos(down) * Math.sin(back) - Math.sin(down) * 0.32 * Math.max(0, Math.sin(back));
    const out = new Vector3(x, Math.max(-0.25, y), z).normalize();
    // The front is combed back over the scalp, so nothing hangs in her face.
    if (out.z > -0.12 && out.y < 0.8) out.z = -0.12 - noise(index + 8) * 0.4;
    out.normalize();
    const root = new Vector3(out.x * 0.365, out.y * 0.375, out.z * 0.435).add(HEAD);
    return {
      root,
      out,
      link: (2.75 + noise(index + 17) * 0.95) / (NODES - 1),
      width: 0.1 + noise(index + 29) * 0.075,
      wave: 0.03 + noise(index + 41) * 0.04,
      seed: index * 1.37,
    };
  });
}

function createStrandTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');
  context.fillStyle = '#3a221a';
  context.fillRect(0, 0, 128, 256);
  for (let strand = 0; strand < 150; strand += 1) {
    const x = noise(strand + 5) * 128;
    const light = noise(strand + 77);
    context.strokeStyle = light > 0.6 ? 'rgba(122, 74, 50, 0.34)' : 'rgba(10, 5, 5, 0.5)';
    context.lineWidth = 0.6 + noise(strand + 31) * 1.5;
    context.beginPath();
    context.moveTo(x, 0);
    context.bezierCurveTo(x + 5, 80, x - 5, 170, x + 2, 256);
    context.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Long loose hair: simulated locks, each drawn as a soft tapering ribbon with thickness. */
export function createHair() {
  const locks = plantLocks();
  const points = new Float32Array(LOCKS * NODES * 3);
  const last = new Float32Array(points.length);
  const at = (lock: number, node: number) => (lock * NODES + node) * 3;
  const place = new Vector3();
  const lean = new Vector3();

  const position = new BufferAttribute(new Float32Array(LOCKS * NODES * SIDES * 3), 3);
  const normal = new BufferAttribute(new Float32Array(position.array.length), 3);
  const uv = new Float32Array(LOCKS * NODES * SIDES * 2);
  const faces: number[] = [];
  for (let lock = 0; lock < LOCKS; lock += 1) {
    for (let node = 0; node < NODES; node += 1) {
      for (let side = 0; side < SIDES; side += 1) {
        const corner = (lock * NODES + node) * SIDES + side;
        const beside = (lock * NODES + node) * SIDES + ((side + 1) % SIDES);
        uv.set([Math.abs((side / SIDES) * 2 - 1) * 0.9 + noise(lock + 60), node / 6], corner * 2);
        if (node < NODES - 1) faces.push(corner, beside, corner + SIDES, beside, beside + SIDES, corner + SIDES);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  const map = createStrandTexture();
  map.wrapS = 1000;
  map.wrapT = 1000;
  const mesh = new Mesh(
    geometry,
    new MeshPhysicalMaterial({ map, roughness: 0.5, envMapIntensity: 0.55, specularIntensity: 0.6 }),
  );
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  /** The first two nodes follow the head, so hair leaves the scalp in the right direction. */
  const pinRoots = (head: Matrix4) => {
    locks.forEach(({ root, out, link }, lock) => {
      place.copy(root).applyMatrix4(head).toArray(points, at(lock, 0));
      lean.copy(out).multiplyScalar(0.16);
      lean.y -= 0.55;
      lean.z -= Math.max(0.12, out.y * 1.1);
      lean.normalize().multiplyScalar(link);
      place.copy(root).add(lean).applyMatrix4(head).toArray(points, at(lock, 1));
    });
  };

  const tangent = new Vector3();
  const across = new Vector3();
  const outwards = new Vector3();
  const centre = new Vector3();
  const facing = new Vector3();

  return {
    mesh,
    /** `head` maps the resting pose of the head to where it is now. */
    reset(head: Matrix4) {
      pinRoots(head);
      locks.forEach(({ link }, lock) => {
        for (let node = 2; node < NODES; node += 1) {
          const from = at(lock, node - 1);
          points.set([points[from], points[from + 1] - link, points[from + 2] - 0.02], at(lock, node));
        }
      });
      last.set(points);
    },
    step(head: Matrix4, air: Air, body: Capsule[]) {
      pinRoots(head);
      locks.forEach(({ link, seed }, lock) => {
        for (let node = 2; node < NODES; node += 1) {
          drift(points, last, at(lock, node), air, 0.35 + node / NODES, seed * 0.35 - node * 0.4, 0.955);
        }
        for (let pass = 0; pass < 4; pass += 1) {
          for (let node = 2; node < NODES; node += 1) {
            hold(points, at(lock, node - 1), at(lock, node), link, node === 2);
            // Keeps locks springy instead of limp.
            hold(points, at(lock, node - 2), at(lock, node), link * 1.97, node <= 3, 0.2);
          }
          for (let node = 2; node < NODES; node += 1) pushOut(points, at(lock, node), body, 0.03);
        }
      });
    },
    show(head: Matrix4) {
      locks.forEach(({ width, wave, seed, out }, lock) => {
        facing.copy(out).transformDirection(head);
        facing.y *= 0.3;
        for (let node = 0; node < NODES; node += 1) {
          const along = node / (NODES - 1);
          const before = at(lock, Math.max(0, node - 1));
          const after = at(lock, Math.min(NODES - 1, node + 1));
          tangent.set(
            points[after] - points[before], points[after + 1] - points[before + 1], points[after + 2] - points[before + 2],
          ).normalize();
          centre.fromArray(points, at(lock, node));
          across.crossVectors(tangent, facing).normalize();
          outwards.crossVectors(across, tangent).normalize();
          const curl = Math.sin(node * 1.05 + seed) * wave * Math.min(1, node / 4);
          centre.addScaledVector(across, curl).addScaledVector(outwards, Math.cos(node * 0.9 + seed) * wave * 0.5 * along);
          const half = width * (0.72 + 0.55 * Math.sin(Math.min(1, along * 1.5) * Math.PI * 0.6)) * Math.pow(1 - along * 0.985, 0.55);
          for (let side = 0; side < SIDES; side += 1) {
            const turn = (side / SIDES) * Math.PI * 2;
            const wide = Math.cos(turn);
            const deep = Math.sin(turn);
            const corner = (lock * NODES + node) * SIDES + side;
            position.setXYZ(
              corner,
              centre.x + across.x * wide * half + outwards.x * deep * half * 0.42,
              centre.y + across.y * wide * half + outwards.y * deep * half * 0.42,
              centre.z + across.z * wide * half + outwards.z * deep * half * 0.42,
            );
            normal.setXYZ(
              corner,
              across.x * wide * 0.6 + outwards.x * deep,
              across.y * wide * 0.6 + outwards.y * deep,
              across.z * wide * 0.6 + outwards.z * deep,
            );
          }
        }
      });
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
  };
}
