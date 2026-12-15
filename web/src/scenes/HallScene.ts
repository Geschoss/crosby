import Phaser from 'phaser';
import { GAME_WIDTH } from '../config.ts';
import { formatReceipt } from '../game/content.ts';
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
  private btnTake!: Phaser.GameObjects.Rectangle;
  private btnCancel!: Phaser.GameObjects.Rectangle;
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

    this.btnTake = this.addCounterButton(48, 760, 'Взять', 0x6d8c6d, () => {
      this.gameState.counterTake();
      this.redrawHud();
    });
    this.btnCancel = this.addCounterButton(200, 760, 'Отменить', 0x8c6d6d, () => {
      this.gameState.counterCancel();
      this.redrawHud();
    });
    this.btnTake.setVisible(false);
    this.btnCancel.setVisible(false);

    this.unsubscribe = this.gameState.subscribe(() => this.redrawHud());
    this.redrawHud();
  }

  private addCounterButton(x: number, y: number, label: string, color: number, onTap: () => void) {
    const w = 132;
    const h = 44;
    const rect = this.add
      .rectangle(x + w / 2, y, w, h, color, 0.95)
      .setStrokeStyle(1, 0xefe4d4)
      .setInteractive({ useHandCursor: true })
      .setDepth(20);
    this.add
      .text(x + w / 2, y, label, {
        fontFamily: 'system-ui',
        fontSize: '15px',
        color: '#fff',
      })
      .setOrigin(0.5)
      .setDepth(21);
    rect.on('pointerdown', onTap);
    return rect;
  }

  update(_time: number, delta: number) {
    this.gameState.tick(delta);
    this.redrawTimers();
    this.updateCounterButtons();
  }

  shutdown() {
    this.unsubscribe();
  }

  private updateCounterButtons() {
    const show = this.gameState.snapshot().atCounter !== null;
    this.btnTake.setVisible(show);
    this.btnCancel.setVisible(show);
    this.btnTake.setActive(show);
    this.btnCancel.setActive(show);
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
    const progress =
      s.activeProgress.length > 0 ? `\nСборка: ${s.activeProgress.join(' · ')}` : '';
    const queue =
      s.queuedOrders.length > 0
        ? `\nОчередь: ${s.queuedOrders.map((o) => `#${o.id}`).join(', ')}`
        : '';

    this.hudText.setText(
      `${s.message}\n\nЧаевые: ${s.tips}${s.lastReview ? ` (${s.lastReview})` : ''}${progress}\n${pitchers}\n${taps}${queue}${active}`,
    );
    this.redrawTimers();
    this.redrawPickupGuests(s.orders);
    this.updateCounterButtons();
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