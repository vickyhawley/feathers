import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';

const basisFrom = new Matrix4();
const basisTo = new Matrix4();
const side = new Vector3();
const third = new Vector3();
const parentTurn = new Quaternion();
const turned = new Quaternion();

function basis(target: Matrix4, along: Vector3, towards: Vector3) {
  side.crossVectors(along, towards).normalize();
  third.crossVectors(side, along).normalize();
  return target.makeBasis(along, third, side);
}

/**
 * Turns a bone so the direction it rested in points `along`, and what rested
 * facing `restTowards` faces `towards`. All directions must be unit length.
 */
export function aim(bone: Object3D, restAlong: Vector3, restTowards: Vector3, along: Vector3, towards: Vector3) {
  basis(basisFrom, restAlong, restTowards).transpose();
  turned.setFromRotationMatrix(basis(basisTo, along, towards).multiply(basisFrom));
  bone.parent?.getWorldQuaternion(parentTurn);
  bone.quaternion.copy(parentTurn.invert().multiply(turned));
  bone.updateMatrixWorld(true);
}

/** Finds the elbow or knee of a two-part limb, bent towards `pole`. `end` is pulled into reach. */
export function bend(start: Vector3, end: Vector3, pole: Vector3, upper: number, lower: number, joint: Vector3) {
  const direction = joint.copy(end).sub(start);
  const full = direction.length() || 1;
  direction.divideScalar(full);
  const reach = Math.min(full, (upper + lower) * 0.9985);
  end.copy(start).addScaledVector(direction, reach);
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  third.copy(pole).addScaledVector(direction, -pole.dot(direction)).normalize();
  joint.multiplyScalar(along).add(start).addScaledVector(third, out);
}
