import { Graphics, Texture } from 'pixi.js';

const TEXTURE_WIDTH = 768;
const TEXTURE_HEIGHT = 192;

/** One soft white feather, quill at the left and tip at the right. */
export function createFeatherTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');

  const middle = TEXTURE_HEIGHT / 2;
  const vane = new Path2D();
  vane.moveTo(50, middle);
  vane.bezierCurveTo(120, 22, 330, 6, 540, 14);
  vane.bezierCurveTo(660, 20, 740, 58, 762, middle + 6);
  vane.bezierCurveTo(700, 158, 560, 186, 400, 184);
  vane.bezierCurveTo(230, 182, 110, 150, 50, middle);

  const shade = context.createLinearGradient(0, 0, 0, TEXTURE_HEIGHT);
  shade.addColorStop(0, '#cdd3de');
  shade.addColorStop(0.2, '#f4f5f8');
  shade.addColorStop(0.55, '#ffffff');
  shade.addColorStop(0.85, '#e6e9ef');
  shade.addColorStop(1, '#b4bccb');
  context.fillStyle = shade;
  context.fill(vane);

  context.save();
  context.clip(vane);
  context.lineWidth = 1.5;
  context.strokeStyle = 'rgba(110, 122, 146, 0.16)';
  for (let x = 40; x < TEXTURE_WIDTH; x += 11) {
    context.beginPath();
    context.moveTo(x, middle);
    context.quadraticCurveTo(x + 40, middle - 40, x + 95, 0);
    context.moveTo(x, middle);
    context.quadraticCurveTo(x + 40, middle + 40, x + 95, TEXTURE_HEIGHT);
    context.stroke();
  }
  const quillShade = context.createLinearGradient(0, 0, 260, 0);
  quillShade.addColorStop(0, 'rgba(84, 96, 124, 0.55)');
  quillShade.addColorStop(1, 'rgba(84, 96, 124, 0)');
  context.fillStyle = quillShade;
  context.fillRect(0, 0, 260, TEXTURE_HEIGHT);
  context.restore();

  context.strokeStyle = 'rgba(128, 138, 160, 0.4)';
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(4, middle);
  context.quadraticCurveTo(400, middle - 6, 740, middle + 4);
  context.stroke();

  const texture = Texture.from(canvas);
  // Mipmaps stop thousands of tiny feathers shimmering when zoomed out.
  texture.source.autoGenerateMipmaps = true;
  texture.source.scaleMode = 'linear';
  texture.source.updateMipmaps();
  return texture;
}

type WingArm = { armX: ArrayLike<number>; armY: ArrayLike<number>; armLength: number };

/**
 * The sculpted limb that carries one wing: broad where it joins her back,
 * tapering along the front edge to the wrist. Drawn behind the feathers.
 */
export function drawWingArm(target: Graphics, side: 1 | -1, { armX, armY, armLength }: WingArm) {
  const last = armX.length - 1;
  const thickness = 16 + armLength * 0.045;
  const edgeAt = (offset: number) =>
    Array.from({ length: armX.length }, (_, point) => {
      const before = Math.max(0, point - 1);
      const after = Math.min(last, point + 1);
      const dx = armX[after] - armX[before];
      const dy = armY[after] - armY[before];
      const length = Math.hypot(dx, dy) || 1;
      const along = point / last;
      // Swells a little at the shoulder and again at the wrist, like a real limb.
      const muscle = Math.pow(1 - along, 0.75) * (1 + 0.22 * Math.sin(along * Math.PI * 2.4));
      const width = offset * thickness * muscle;
      return { x: armX[point] + (dy / length) * width, y: armY[point] - (dx / length) * width };
    });

  target.clear();
  const outer = edgeAt(1);
  const inner = edgeAt(-0.9).reverse();
  const mirror = (points: { x: number; y: number }[]) =>
    points.map(({ x, y }) => ({ x: x * side, y }));
  const shoulder = [{ x: 0, y: armY[0] + thickness * 0.5 }, { x: 0, y: armY[0] - thickness * 1.5 - 30 }];
  target.poly([...mirror(shoulder), ...mirror(outer), ...mirror(inner)]).fill({ color: 0xc9c5c0 });
  const crease = (offset: number, width: number, color: number, alpha: number) => {
    const line = mirror(edgeAt(offset));
    target.moveTo(line[0].x, line[0].y);
    for (const point of line) target.lineTo(point.x, point.y);
    target.stroke({ width: Math.max(1.5, thickness * width), color, alpha, cap: 'round', join: 'round' });
  };
  crease(0.62, 0.34, 0xf4f1ea, 0.9);
  crease(0.12, 0.12, 0x6f707c, 0.5);
  crease(0.98, 0.06, 0x8d8c94, 0.7);
}
