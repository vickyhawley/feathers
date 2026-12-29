import { Container, Sprite, Texture } from 'pixi.js';
import { noise } from './wingLayout';

const CLOUD_COUNT = 14;
const SPREAD_X = 9000;
const SPREAD_Y = 6400;

function createCloudTexture(seed: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 200;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not available');
  for (let puff = 0; puff < 34; puff += 1) {
    const across = noise(puff + seed);
    const radius = 8 + (24 + noise(puff + seed + 0.3) * 42) * Math.sin(across * Math.PI);
    const x = 70 + across * 372;
    const y = 122 - noise(puff + seed + 0.6) * 46 * Math.sin(across * Math.PI);
    const shade = context.createRadialGradient(x, y, 0, x, y, radius);
    shade.addColorStop(0, 'rgba(255, 248, 240, 0.3)');
    shade.addColorStop(1, 'rgba(255, 248, 240, 0)');
    context.fillStyle = shade;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return Texture.from(canvas);
}

/** Soft clouds that stream downwards, so the climb is felt even when the land is gone. */
export function createClouds() {
  const view = new Container();
  const textures = [40, 140, 240, 340].map(createCloudTexture);
  const clouds = Array.from({ length: CLOUD_COUNT }, (_, index) => {
    const cloud = new Sprite(textures[index % textures.length]);
    cloud.anchor.set(0.5);
    cloud.x = (noise(index + 11) - 0.5) * SPREAD_X;
    cloud.scale.set(2.4 + noise(index + 21) * 4.2);
    if (index % 3 === 0) cloud.scale.x *= -1;
    view.addChild(cloud);
    return cloud;
  });
  return {
    view,
    drift(climbed: number) {
      clouds.forEach((cloud, index) => {
        // Bigger clouds are nearer, so they pass faster.
        const travelled = noise(index + 31) * SPREAD_Y + climbed * (0.5 + cloud.scale.y * 0.14);
        cloud.y = (travelled % SPREAD_Y) - SPREAD_Y * 0.62;
      });
    },
  };
}
