import Phaser from 'phaser';
import { GAME_WIDTH } from '../config.ts';
import { paintHallBackground } from '../art/hallBackground.ts';
import { formatReceipt } from '../game/content.ts';
import { GameState } from '../game/GameState.ts';
import type { Order } from '../game/types.ts';
import { FrothMiniGame } from '../ui/FrothMiniGame.ts';
import { ZONES } from '../zones/layout.ts';

const HUD_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: '13px',
  color: '#f4efe8',
  wordWrap: { width: 168 },
};

export class HallScene extends Phaser.Scene {
  private gameState = new GameState();
  private hudText!: Phaser.GameObjects.Text;
  private receiptText!: Phaser.GameObjects.Text;
  private progressText!: Phaser.GameObjects.Text;
  private btnTake!: Phaser.GameObjects.Container;
  private btnCancel!: Phaser.GameObjects.Container;
  private frothGame: FrothMiniGame | null = null;

  constructor() {
    super('Hall');
  }

  create() {
    this.cameras.main.setBackgroundColor('#3d3630');
    paintHallBackground(this);
    this.add
      .text(GAME_WIDTH / 2, 28, 'Crosby — прототип v1', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '16px',
        color: '#3d3630',
      })
      .setOrigin(0.5, 0);

    for (const zone of ZONES) {
      const rect = this.add
        .rectangle(zone.x + zone.w / 2, zone.y + zone.h / 2, zone.w, zone.h, zone.color, 0.92)
        .setStrokeStyle(2, 0xefe4d4, 0.35)
        .setInteractive({ useHandCursor: true });
      this.add
        .text(zone.x + zone.w / 2, zone.y + zone.h / 2, zone.label, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          color: zone.y < 400 ? '#fff' : '#1a1614',
          align: 'center',
        })
        .setOrigin(0.5);
      rect.on('pointerdown', () => {
        this.gameState.handleStation(zone.id);
      });
    }

    this.add.rectangle(GAME_WIDTH / 2, 476, GAME_WIDTH - 24, 152, 0x332b25);
    this.hudText = this.add.text(22, 407, '', HUD_STYLE);
    this.receiptText = this.add.text(201, 407, '', HUD_STYLE);
    this.progressText = this.add.text(16, 796, '', {
      ...HUD_STYLE,
      color: '#332b25',
      wordWrap: { width: GAME_WIDTH - 32 },
    });

    this.btnTake = this.addCounterButton(48, 760, 'Взять', 0x6d8c6d, () => {
      this.gameState.counterTake();
    });
    this.btnCancel = this.addCounterButton(200, 760, 'Отменить', 0x8c6d6d, () => {
      this.gameState.counterCancel();
    });
    const unsubscribe = this.gameState.subscribe(() => this.redrawHud());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      this.frothGame?.destroy();
      this.frothGame = null;
      this.pickupLabels.clear();
    });
    this.redrawHud();
  }

  private addCounterButton(x: number, y: number, label: string, color: number, onTap: () => void) {
    const w = 132;
    const h = 44;
    const rect = this.add
      .rectangle(x + w / 2, y, w, h, color, 0.95)
      .setStrokeStyle(1, 0xefe4d4)
      .setInteractive({ useHandCursor: true });
    const text = this.add
      .text(x + w / 2, y, label, {
        fontFamily: 'system-ui',
        fontSize: '15px',
        color: '#fff',
      })
      .setOrigin(0.5);
    rect.on('pointerdown', onTap);
    return this.add.container(0, 0, [rect, text]);
  }

  update(_time: number, delta: number) {
    this.gameState.tick(delta);
    this.frothGame?.update(delta);
  }

  private redrawHud() {
    const s = this.gameState.snapshot();
    const pitcherStatus = { clean: 'чист', in_use: 'занят', dirty: 'грязн.', washing: 'в мойке' };
    const tapStatus = { idle: 'своб.', brewing: 'варит', ready: 'готов' };
    const pitchers = s.pitchers.map((p) => `П${p.id + 1}: ${pitcherStatus[p.status]}`).join(' · ');
    const taps = s.taps.map((t) => `К${t.id + 1}: ${tapStatus[t.status]}`).join(' · ');
    const queue = s.queuedOrders.map((o) => `#${o.id}`).join(', ') || 'пусто';
    const preview = s.atCounter;
    const receipt = preview?.receipt ?? s.activeReceipt;
    const receiptTitle = preview ? `Заказ гостя #${preview.id}` : `Чек #${s.activeOrderId}`;
    this.receiptText.setText(receipt ? `${receiptTitle}\n${formatReceipt(receipt)}` : 'Здесь появится чек.');
    this.hudText.setText(`${pitchers}\n${taps}\nОчередь: ${queue} · Чаевые: ${s.tips}\n\n${s.message}`);
    this.progressText.setText(s.activeProgress.join(' · '));
    this.redrawPickupGuests(s.pickupOrders);
    this.btnTake.setVisible(preview !== null);
    this.btnCancel.setVisible(preview !== null);

    if (s.frothSession && !this.frothGame) {
      this.frothGame = new FrothMiniGame(this, s.frothSession.temp, (quality) => {
        this.gameState.completeFroth(quality);
      });
    } else if (!s.frothSession && this.frothGame) {
      this.frothGame.destroy();
      this.frothGame = null;
    }
  }

  private pickupLabels = new Map<number, Phaser.GameObjects.Text>();

  private redrawPickupGuests(orders: Order[]) {
    for (const [slot, label] of this.pickupLabels) {
      const still = orders.some((o) => o.phase === 'at_pickup' && o.pickupSlot === slot);
      if (!still) {
        label.destroy();
        this.pickupLabels.delete(slot);
      }
    }
    for (const order of orders) {
      if (order.phase !== 'at_pickup' || order.pickupSlot === null) continue;
      const zone = ZONES.find((z) => z.id === (`pickup${order.pickupSlot}` as const));
      if (!zone) continue;
      let label = this.pickupLabels.get(order.pickupSlot);
      if (!label) {
        label = this.add
          .text(zone.x + zone.w / 2, zone.y + 43, '', {
            fontSize: '12px',
            color: '#1a1614',
            fontFamily: 'system-ui',
          })
          .setOrigin(0.5, 0);
        this.pickupLabels.set(order.pickupSlot, label);
      }
      label.setText(`#${order.id} · ${Math.ceil(order.waitMs / 1000)} с`);
    }
  }
}