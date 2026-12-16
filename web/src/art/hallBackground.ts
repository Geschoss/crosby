import type Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config.ts';

/** Procedural Crosby-ish pixel hall (v1 draft, no external assets). */
export function paintHallBackground(scene: Phaser.Scene): Phaser.GameObjects.RenderTexture {
  const rt = scene.add.renderTexture(0, 0, GAME_WIDTH, GAME_HEIGHT).setOrigin(0, 0).setDepth(0);
  const g = scene.make.graphics({}, false);

  // Floor — light oak planks
  for (let y = 200; y < GAME_HEIGHT; y += 8) {
    const shade = y % 16 === 0 ? 0xc9a87c : 0xd4b896;
    g.fillStyle(shade, 1);
    g.fillRect(0, y, GAME_WIDTH, 8);
  }

  // Back wall
  g.fillStyle(0xe8e4dc, 1);
  g.fillRect(0, 0, GAME_WIDTH, 210);

  // White counter block
  g.fillStyle(0xf5f3ef, 1);
  g.fillRect(0, 180, GAME_WIDTH, 48);
  g.lineStyle(2, 0xd8d0c4, 1);
  g.strokeRect(0, 180, GAME_WIDTH, 48);

  // Plants (green accents)
  const plant = (x: number, y: number, w: number, h: number) => {
    g.fillStyle(0x5a8f5a, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(0x3d6b3d, 1);
    g.fillRect(x + 2, y + h - 6, w - 4, 6);
  };
  plant(8, 140, 28, 40);
  plant(GAME_WIDTH - 36, 130, 32, 50);
  plant(GAME_WIDTH - 80, 400, 24, 56);

  // Warm ceiling lights
  g.fillStyle(0xfff0d0, 1);
  g.fillRect(100, 54, 28, 8);
  g.fillRect(262, 54, 28, 8);

  // Grey sofa silhouette (decor)
  g.fillStyle(0x9a9590, 1);
  g.fillRect(24, 338, 106, 40);
  g.fillStyle(0x7f7a76, 1);
  g.fillRect(24, 338, 106, 8);

  rt.draw(g);
  g.destroy();
  return rt;
}