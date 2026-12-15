import Phaser from 'phaser';
import { GAME_WIDTH } from '../config.ts';
import { MILK_LABEL, ADDITIVE_LABEL, formatReceipt } from '../game/content.ts';
import { GameState } from '../game/GameState.ts';
import type { Order } from '../game/types.ts';
import { ZONES } from '../zones/layout.ts';

const HUD_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: '13px',
  color: '#f4efe8',
  wordWrap: { width: GAME_WIDTH - 32 },
};

export class HallScene extends Phaser.Scene {
  private gameState = new GameState();
  private hudText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private unsubscribe = () => {};

  constructor() {
    super('Hall');
  }

  create() {
    this.cameras.main.setBackgroundColor('#3d3630');
    this.add
      .text(GAME_WIDTH / 2, 28, 'Crosby v0 — серый зал', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '16px',
        color: '#f0e6d8',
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
          color: '#1a1614',
          align: 'center',
        })
        .setOrigin(0.5);
      rect.on('pointerdown', () => {
        this.gameState.handleStation(zone.id);
        this.redrawHud();
      });
    }

    this.hudText = this.add.text(16, 400, '', HUD_STYLE).setDepth(10);
    this.timerText = this.add.text(16, 500, '', {
      ...HUD_STYLE,
      fontSize: '12px',
      color: '#d4c4a8',
    });

    this.unsubscribe = this.gameState.subscribe(() => this.redrawHud());
    this.redrawHud();
  }

  update(_time: number, delta: number) {
    this.gameState.tick(delta);
    this.redrawTimers();
  }

  shutdown() {
    this.unsubscribe();
  }

  private redrawHud() {
    const s = this.gameState.snapshot();
    const pitchers = s.pitchers
      .map((p) => `P${p.id + 1}:${p.status}${p.milk ? `/${p.milk}` : ''}`)
      .join('  ');
    const taps = s.taps.map((t) => `К${t.id + 1}:${t.status}`).join('  ');
    const active =
      s.activeReceipt && s.activeOrderId
        ? `\n--- чек #${s.activeOrderId} ---\n${formatReceipt(s.activeReceipt)}`
        : '';
    const guest = s.queueGuest
      ? `\nВ очереди #${s.queueGuest.id}: ${MILK_LABEL[s.queueGuest.receipt.milk]}, ${ADDITIVE_LABEL[s.queueGuest.receipt.additive]}`
      : '';

    this.hudText.setText(
      `${s.message}\n\nЧаевые: ${s.tips}${s.lastReview ? ` (${s.lastReview})` : ''}\n${pitchers}\n${taps}${guest}${active}`,
    );
    this.redrawTimers();
    this.redrawPickupGuests(s.orders);
  }

  private redrawTimers() {
    const s = this.gameState.snapshot();
    const lines = s.orders
      .filter((o): o is Order & { pickupSlot: number } => o.phase === 'at_pickup' && o.pickupSlot !== null)
      .map((o) => {
        const sec = Math.max(0, Math.ceil(o.waitMs / 1000));
        return `Выдача ${o.pickupSlot + 1} · #${o.id}: ${sec}s`;
      });
    this.timerText.setText(lines.length ? lines.join('\n') : 'Таймеры гостей появятся после «Взять» у кассы.');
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
          .text(zone.x + zone.w / 2, zone.y + 12, '', {
            fontSize: '10px',
            color: '#fff',
            fontFamily: 'system-ui',
          })
          .setOrigin(0.5, 0);
        this.pickupLabels.set(order.pickupSlot, label);
      }
      label.setText(`#${order.id}`);
    }
  }
}