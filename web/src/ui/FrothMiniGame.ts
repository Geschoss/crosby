import type Phaser from 'phaser';
import { FROTH_MIN_QUALITY, GAME_HEIGHT, GAME_WIDTH } from '../config.ts';
import { TEMP_LABEL } from '../game/content.ts';
import type { TempId } from '../game/types.ts';

const IDEAL_TEMP: Record<TempId, number> = { hot: 82, warm: 56 };
const TEMP_TOLERANCE = 20;
const BAR_WIDTH = 280;
const BAR_LEFT = (GAME_WIDTH - BAR_WIDTH) / 2;
const FOAM_DURATION_MS = 2200;
const FULL_FOAM_DISTANCE = 520;

export class FrothMiniGame {
  private container: Phaser.GameObjects.Container;
  private phase: 'temp' | 'foam' | 'done' = 'temp';
  private elapsed = 0;
  private tempValue = 0;
  private foamDistance = 0;
  private tempNeedle: Phaser.GameObjects.Rectangle;
  private foamBar: Phaser.GameObjects.Rectangle;
  private idealTemp: number;
  private scene: Phaser.Scene;
  private onDone: (quality: number) => void;

  constructor(
    scene: Phaser.Scene,
    targetTemp: TempId,
    onDone: (quality: number) => void,
  ) {
    this.scene = scene;
    this.onDone = onDone;
    this.idealTemp = IDEAL_TEMP[targetTemp];
    const x = GAME_WIDTH / 2;
    const y = GAME_HEIGHT / 2;
    this.container = scene.add.container(0, 0).setDepth(100);
    const dim = scene.add.rectangle(x, y, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.72).setInteractive();
    const panel = scene.add.rectangle(x, y - 20, 340, 380, 0x2a2420).setStrokeStyle(2, 0xe8dcc8);
    const title = scene.add.text(x, y - 150, 'Капучинатор', {
      fontFamily: 'system-ui', fontSize: '20px', color: '#f5ebe0',
    }).setOrigin(0.5);
    const hint = scene.add.text(x, y - 110,
      'Температура: ' + TEMP_LABEL[targetTemp] + '. Останови ползунок в зелёной зоне.', {
        fontFamily: 'system-ui', fontSize: '15px', color: '#e8dcc8',
        align: 'center', wordWrap: { width: 290 },
      }).setOrigin(0.5);

    const tempBar = scene.add.rectangle(x, y - 40, BAR_WIDTH, 16, 0x554a42);
    const tempZone = scene.add.rectangle(
      BAR_LEFT + BAR_WIDTH * this.idealTemp / 100, y - 40,
      2 * TEMP_TOLERANCE * (1 - FROTH_MIN_QUALITY) * BAR_WIDTH / 100, 20, 0x6d9a6d,
    );
    this.tempNeedle = scene.add.rectangle(BAR_LEFT, y - 40, 6, 28, 0xf0e6d8);
    const foamTrack = scene.add.rectangle(x, y + 40, BAR_WIDTH, 20, 0x554a42).setVisible(false);
    this.foamBar = scene.add.rectangle(BAR_LEFT, y + 40, BAR_WIDTH, 18, 0xe8dcc8)
      .setOrigin(0, 0.5).setScale(0, 1).setVisible(false);

    const button = scene.add.rectangle(x, y + 120, 200, 44, 0x526e52)
      .setInteractive({ useHandCursor: true });
    const label = scene.add.text(x, y + 120, 'Стоп', {
      fontFamily: 'system-ui', fontSize: '16px', color: '#fff',
    }).setOrigin(0.5);
    button.on('pointerdown', () => {
      this.phase = 'foam';
      this.elapsed = 0;
      hint.setText('Пена: удерживай палец или кнопку мыши и води влево-вправо.');
      foamTrack.setVisible(true);
      this.foamBar.setVisible(true);
      button.disableInteractive().setVisible(false);
      label.setVisible(false);
    });

    this.container.add([
      dim, panel, title, hint, tempBar, tempZone, this.tempNeedle,
      foamTrack, this.foamBar, button, label,
    ]);
    scene.input.on('pointermove', this.onMove, this);
  }

  private onMove(pointer: Phaser.Input.Pointer) {
    if (this.phase !== 'foam' || !pointer.isDown) return;
    this.foamDistance += Math.abs(pointer.x - pointer.prevPosition.x);
    this.foamBar.scaleX = Math.min(1, this.foamDistance / FULL_FOAM_DISTANCE);
  }

  update(delta: number) {
    this.elapsed += delta;
    if (this.phase === 'temp') {
      this.tempValue = 100 - Math.abs(100 - (this.elapsed * 0.08) % 200);
      this.tempNeedle.x = BAR_LEFT + this.tempValue * BAR_WIDTH / 100;
    }
    if (this.phase === 'foam' && this.elapsed >= FOAM_DURATION_MS) {
      const tempScore = Math.max(0, 1 - Math.abs(this.tempValue - this.idealTemp) / TEMP_TOLERANCE);
      this.phase = 'done';
      this.onDone(Math.min(tempScore, this.foamBar.scaleX));
    }
  }

  destroy() {
    this.scene.input.off('pointermove', this.onMove, this);
    this.container.destroy();
  }
}
