import { GlProgram, Matrix, Shader, Texture, UniformGroup } from 'pixi.js';

/** The joint each wing beats from, beside her shoulder blade. */
export const WING_JOINT = { x: 30, y: -30 };

/** How a wing is bent at one moment. Angles are in radians, positive is downwards. */
export type WingFlex = {
  base: number;
  beat: number;
  phase: number;
  /** How far the tips trail behind the shoulder, in radians of the beat. */
  lag: number;
  /** Small ripple through the outer feathers. */
  ripple: number;
  /** How much the wing draws in as it rises. */
  fold: number;
  seconds: number;
  reach: number;
};

/**
 * Bends every feather around the shoulder. The turn depends on distance from the
 * joint, so the wing curves instead of swinging like a board. `bendPoint` below is
 * the same calculation in TypeScript, for the limb: keep the two in step.
 */
const vertex = `
attribute vec2 aVertex;
attribute vec2 aUV;
attribute vec4 aColor;
attribute vec2 aPosition;
attribute float aRotation;

uniform mat3 uTranslationMatrix;
uniform vec4 uColor;
uniform vec4 uBeat;   // base, beat, phase, lag
uniform vec4 uDetail; // ripple, fold, seconds, reach
uniform vec3 uJoint;  // x, y, side

varying vec2 vUV;
varying vec4 vColor;

void main(void) {
  vec2 arm = aPosition - uJoint.xy;
  float out_ = min(1.2, length(arm) / uDetail.w);
  float phase = uBeat.z - uBeat.w * out_;
  float bend = uBeat.x + uBeat.y * sin(phase) * (0.72 + 0.28 * out_);
  bend += uDetail.x * out_ * out_ * sin(uDetail.z * 5.0 + out_ * 11.0 + arm.y * 0.004);
  float turn = bend * uJoint.z;
  float drawn = 1.0 - uDetail.y * out_ * (0.5 - 0.5 * cos(phase));
  float c = cos(turn);
  float s = sin(turn);
  vec2 position = uJoint.xy + mat2(c, s, -s, c) * arm * drawn;

  float cr = cos(aRotation + turn);
  float sr = sin(aRotation + turn);
  // Bending spreads the outer feathers apart, so they widen to keep overlapping.
  vec2 corner = aVertex * vec2(1.0 + 0.5 * uBeat.y * out_, 1.0 + 1.3 * uBeat.y * out_);
  position += vec2(corner.x * cr - corner.y * sr, corner.x * sr + corner.y * cr);

  gl_Position = vec4((uTranslationMatrix * vec3(position, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vColor = vec4(aColor.rgb * aColor.a, aColor.a) * uColor;
}`;

const fragment = `
varying vec2 vUV;
varying vec4 vColor;
uniform sampler2D uTexture;
void main(void) {
  gl_FragColor = texture2D(uTexture, vUV) * vColor;
}`;

export function createWingShader(side: 1 | -1) {
  const flex = new UniformGroup({
    uBeat: { value: new Float32Array(4), type: 'vec4<f32>' },
    uDetail: { value: new Float32Array([0, 0, 0, 1]), type: 'vec4<f32>' },
    uJoint: { value: new Float32Array([WING_JOINT.x * side, WING_JOINT.y, side]), type: 'vec3<f32>' },
  });
  const shader = new Shader({
    glProgram: GlProgram.from({ vertex, fragment, name: 'wing-flex' }),
    resources: {
      flex,
      uTexture: Texture.WHITE.source,
      // Replaced by PixiJS with the container's own transform and colour.
      uniforms: {
        uTranslationMatrix: { value: new Matrix(), type: 'mat3x3<f32>' },
        uColor: { value: new Float32Array(4), type: 'vec4<f32>' },
        uRound: { value: 0, type: 'f32' },
        uResolution: { value: [0, 0], type: 'vec2<f32>' },
      },
    },
  });
  return {
    shader,
    setFlex({ base, beat, phase, lag, ripple, fold, seconds, reach }: WingFlex) {
      flex.uniforms.uBeat.set([base, beat, phase, lag]);
      flex.uniforms.uDetail.set([ripple, fold, seconds % 1000, reach]);
      flex.update();
    },
  };
}

export function bendPoint(x: number, y: number, side: 1 | -1, flex: WingFlex) {
  const jointX = WING_JOINT.x * side;
  const armX = x - jointX;
  const armY = y - WING_JOINT.y;
  const out = Math.min(1.2, Math.hypot(armX, armY) / flex.reach);
  const phase = flex.phase - flex.lag * out;
  let bend = flex.base + flex.beat * Math.sin(phase) * (0.72 + 0.28 * out);
  bend += flex.ripple * out * out * Math.sin((flex.seconds % 1000) * 5 + out * 11 + armY * 0.004);
  const turn = bend * side;
  const drawn = 1 - flex.fold * out * (0.5 - 0.5 * Math.cos(phase));
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return {
    turn,
    x: jointX + (armX * cos - armY * sin) * drawn,
    y: WING_JOINT.y + (armX * sin + armY * cos) * drawn,
  };
}
