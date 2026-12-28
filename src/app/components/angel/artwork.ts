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

export const FIGURE_BOUNDS = { halfWidth: 190, top: -250, bottom: 600 };

/** A child seen from behind, with the wings meeting at the shoulders. */
export function createFigure(): Graphics {
  const figure = new Graphics();
  figure.ellipse(0, -222, 74, 15).stroke({ width: 3, color: 0xf3e3bd, alpha: 0.9 });

  figure
    .moveTo(-26, -52)
    .bezierCurveTo(-62, -40, -76, 10, -84, 80)
    .bezierCurveTo(-100, 240, -150, 400, -176, 560)
    .bezierCurveTo(-120, 596, -50, 586, 0, 598)
    .bezierCurveTo(50, 586, 120, 596, 176, 560)
    .bezierCurveTo(150, 400, 100, 240, 84, 80)
    .bezierCurveTo(76, 10, 62, -40, 26, -52)
    .closePath()
    .fill({ color: 0xaab4c8 });
  const folds: [number, number][] = [[-22, -104], [-8, -42], [6, 22], [20, 88]];
  for (const [top, hem] of folds) {
    figure
      .moveTo(top, 130)
      .bezierCurveTo(top, 280, hem * 0.8, 420, hem, 578)
      .stroke({ width: 3, color: 0x7e8aa3, alpha: 0.5 });
  }

  figure.roundRect(-17, -88, 34, 48, 14).fill({ color: 0x8d7466 });
  figure
    .moveTo(0, -204)
    .bezierCurveTo(48, -204, 66, -168, 62, -128)
    .bezierCurveTo(60, -92, 40, -66, 0, -64)
    .bezierCurveTo(-40, -66, -60, -92, -62, -128)
    .bezierCurveTo(-66, -168, -48, -204, 0, -204)
    .closePath()
    .fill({ color: 0x2b2430 });
  return figure;
}
