import { TIMINGS, TIPS } from '../config.ts';
import { formatReceipt, MILK_LABEL, randomReceipt } from './content.ts';
import type {
  CupDraft,
  CupSize,
  EspressoTap,
  MilkId,
  Order,
  Pitcher,
  Receipt,
  StationId,
  TipOutcome,
  AdditiveId,
} from './types.ts';

export type GameSnapshot = {
  orders: Order[];
  pitchers: Pitcher[];
  taps: EspressoTap[];
  cup: CupDraft;
  queueGuest: Order | null;
  activeOrderId: number | null;
  activeReceipt: Receipt | null;
  tips: number;
  lastReview: TipOutcome | null;
  message: string;
  nextOrderId: number;
};

type Listener = () => void;

export class GameState {
  private orders: Order[] = [];
  private pitchers: Pitcher[] = [
    { id: 0, status: 'clean', orderId: null, milk: null, additive: null, steamed: false, washMs: 0 },
    { id: 1, status: 'clean', orderId: null, milk: null, additive: null, steamed: false, washMs: 0 },
  ];
  private taps: EspressoTap[] = [
    { id: 0, status: 'idle', brewMs: 0, shots: null, pendingOrderId: null },
    { id: 1, status: 'idle', brewMs: 0, shots: null, pendingOrderId: null },
  ];
  private cup: CupDraft = { orderId: null, size: null, shots: null, pitcherId: null };
  private activeOrderId: number | null = null;
  private nextOrderId = 1;
  private tips = 0;
  private lastReview: TipOutcome | null = null;
  private message = 'Тап по гостю у кассы → Взять заказ.';
  private spawnMs = 4_000;
  private listeners = new Set<Listener>();

  constructor() {
    this.spawnGuest();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  private setMessage(text: string) {
    this.message = text;
  }

  snapshot(): GameSnapshot {
    const activeOrder = this.activeOrderId
      ? this.orders.find((o) => o.id === this.activeOrderId && o.phase === 'at_pickup')
      : null;
    return {
      orders: [...this.orders],
      pitchers: this.pitchers.map((p) => ({ ...p })),
      taps: this.taps.map((t) => ({ ...t })),
      cup: { ...this.cup },
      queueGuest: this.orders.find((o) => o.phase === 'queued') ?? null,
      activeOrderId: this.activeOrderId,
      activeReceipt: activeOrder?.receipt ?? null,
      tips: this.tips,
      lastReview: this.lastReview,
      message: this.message,
      nextOrderId: this.nextOrderId,
    };
  }

  tick(deltaMs: number) {
    for (const tap of this.taps) {
      if (tap.status === 'brewing') {
        tap.brewMs -= deltaMs;
        if (tap.brewMs <= 0) {
          tap.status = 'ready';
          tap.brewMs = 0;
          this.setMessage(`Кран ${tap.id + 1}: эспрессо готов — забери.`);
        }
      }
    }

    for (const p of this.pitchers) {
      if (p.status === 'washing') {
        p.washMs -= deltaMs;
        if (p.washMs <= 0) {
          p.status = 'clean';
          p.washMs = 0;
          p.orderId = null;
          p.milk = null;
          p.additive = null;
          p.steamed = false;
          this.setMessage(`Питчер ${p.id + 1} чистый.`);
        }
      }
    }

    for (const order of this.orders) {
      if (order.phase === 'at_pickup') {
        order.waitMs -= deltaMs;
        if (order.waitMs <= 0) {
          this.guestLeft(order);
        }
      }
    }

    this.spawnMs -= deltaMs;
    if (this.spawnMs <= 0) {
      const queued = this.orders.filter((o) => o.phase === 'queued').length;
      const atPickup = this.orders.filter((o) => o.phase === 'at_pickup').length;
      if (queued < 2 && atPickup < 3) {
        this.spawnGuest();
      }
      this.spawnMs = TIMINGS.guestSpawnInterval;
    }

    this.notify();
  }

  private spawnGuest() {
    const receipt = randomReceipt();
    const order: Order = {
      id: this.nextOrderId++,
      receipt,
      phase: 'queued',
      pickupSlot: null,
      waitMs: TIMINGS.guestWaitAtPickup,
      waitInitialMs: TIMINGS.guestWaitAtPickup,
    };
    this.orders.push(order);
    this.setMessage(`Гость #${order.id} в очереди.`);
    this.notify();
  }

  private freePickupSlot(): number | null {
    const used = new Set(
      this.orders.filter((o) => o.phase === 'at_pickup' && o.pickupSlot !== null).map((o) => o.pickupSlot!),
    );
    for (let i = 0; i < 3; i++) {
      if (!used.has(i)) return i;
    }
    return null;
  }

  handleStation(station: StationId) {
    switch (station) {
      case 'queue':
        this.tapQueueGuest();
        break;
      case 'register':
        this.tapRegister();
        break;
      case 'pickup0':
      case 'pickup1':
      case 'pickup2':
        this.tapPickup(Number(station.replace('pickup', '')) as 0 | 1 | 2);
        break;
      case 'machine0':
      case 'machine1':
        this.tapMachine(Number(station.replace('machine', '')) as 0 | 1);
        break;
      case 'fridge':
        this.cycleMilk();
        break;
      case 'cabinet':
        this.cycleAdditiveOnActivePitcher();
        break;
      case 'pitchers':
        this.cyclePitcherFocus();
        break;
      case 'frother':
        this.tapFrother();
        break;
      case 'cups':
        this.cycleCupSize();
        break;
      case 'dishwasher':
        this.tapDishwasher();
        break;
    }
    this.notify();
  }

  private tapQueueGuest() {
    const guest = this.orders.find((o) => o.phase === 'queued');
    if (!guest) {
      this.setMessage('Очередь пуста.');
      return;
    }
    const slot = this.freePickupSlot();
    if (slot === null) {
      this.setMessage('Нет свободного места выдачи — отпусти гостя или поторопись.');
      return;
    }
    guest.phase = 'at_pickup';
    guest.pickupSlot = slot;
    guest.waitMs = TIMINGS.guestWaitAtPickup;
    guest.waitInitialMs = TIMINGS.guestWaitAtPickup;
    this.activeOrderId = guest.id;
    this.cup = { orderId: null, size: null, shots: null, pitcherId: null };
    this.setMessage(`Заказ #${guest.id} взят.\n${formatReceipt(guest.receipt)}`);
  }

  private tapRegister() {
    const active = this.orders.filter((o) => o.phase === 'at_pickup');
    if (active.length === 0) {
      this.setMessage('Нет активных заказов на выдаче.');
      return;
    }
    const idx = active.findIndex((o) => o.id === this.activeOrderId);
    const next = active[(idx + 1) % active.length]!;
    this.activeOrderId = next.id;
    this.setMessage(`Активный заказ #${next.id}.\n${formatReceipt(next.receipt)}`);
  }

  private tapPickup(slot: 0 | 1 | 2) {
    const order = this.orders.find((o) => o.phase === 'at_pickup' && o.pickupSlot === slot);
    if (!order) {
      this.setMessage(`Выдача ${slot + 1}: пусто.`);
      return;
    }
    this.activeOrderId = order.id;
    const ok = this.validateCup(order.receipt, order.id);
    if (!ok) {
      this.lastReview = 'bad';
      this.setMessage(`Заказ #${order.id}: рецепт не сошёлся — плохой отзыв.`);
      this.discardOrder(order);
      return;
    }
    const ratio = order.waitMs / order.waitInitialMs;
    const outcome: TipOutcome = ratio >= TIPS.goodThreshold ? 'good' : 'neutral';
    this.lastReview = outcome;
    this.tips += outcome === 'good' ? 3 : outcome === 'neutral' ? 1 : 0;
  this.setMessage(
      outcome === 'good'
        ? `Отлично! Щедрые чаевые. Всего: ${this.tips}`
        : `Ок, но медленно. Небольшие чаевые. Всего: ${this.tips}`,
    );
    if (this.cup.pitcherId !== null) {
      this.markPitcherDirtyAfterPour(this.cup.pitcherId);
    }
    order.phase = 'served';
    order.pickupSlot = null;
    if (this.cup.orderId === order.id) {
      this.cup = { orderId: null, size: null, shots: null, pitcherId: null };
    }
    this.orders = this.orders.filter((o) => o.phase !== 'served');
    if (this.activeOrderId === order.id) this.activeOrderId = null;
  }

  private validateCup(receipt: Receipt, orderId: number): boolean {
    if (this.cup.orderId !== orderId) return false;
    if (this.cup.size !== receipt.cup) return false;
    if (this.cup.shots !== receipt.shots) return false;
    if (this.cup.pitcherId === null) return false;
    const p = this.pitchers.find((x) => x.id === this.cup.pitcherId);
    if (!p || p.orderId !== orderId) return false;
    if (p.milk !== receipt.milk) return false;
    if (p.additive !== receipt.additive) return false;
    if (!p.steamed) return false;
    return true;
  }

  private tapMachine(tapId: 0 | 1) {
    if (!this.requireActiveOrder()) return;
    const tap = this.taps[tapId]!;
    if (tap.status === 'ready') {
      this.pourEspressoFromTap(tap);
      return;
    }
    if (tap.status === 'brewing') {
      this.setMessage(`Кран ${tapId + 1} ещё варит…`);
      return;
    }
    const order = this.getActiveOrder();
    if (!order) return;
    tap.status = 'brewing';
    tap.brewMs = TIMINGS.espressoBrew;
    tap.shots = order.receipt.shots;
    tap.pendingOrderId = order.id;
    this.setMessage(`Кран ${tapId + 1}: варка ${order.receipt.shots} shots…`);
  }

  private pourEspressoFromTap(tap: EspressoTap) {
    if (!tap.pendingOrderId || tap.shots === null) return;
    const order = this.orders.find((o) => o.id === tap.pendingOrderId);
    if (!order) {
      tap.status = 'idle';
      tap.shots = null;
      tap.pendingOrderId = null;
      return;
    }
    const pitcher = this.pitchers.find(
      (p) => p.status === 'in_use' && p.orderId === order.id && !p.steamed,
    );
    if (!pitcher) {
      this.setMessage('Сначала займи питчер молоком для этого заказа.');
      return;
    }
    if (this.cup.shots !== null) {
      this.setMessage('Эспрессо уже в питчере для текущего стакана.');
      return;
    }
    pitcher.steamed = false;
    this.cup = {
      orderId: order.id,
      size: this.cup.size,
      shots: tap.shots,
      pitcherId: pitcher.id,
    };
    const poured = tap.shots;
    tap.status = 'idle';
    tap.shots = null;
    tap.pendingOrderId = null;
    this.setMessage(`Эспрессо (${poured}) в питчер ${pitcher.id + 1}. Дальше — капучинатор.`);
  }

  private cycleMilk() {
    if (!this.requireActiveOrder()) return;
    const order = this.getActiveOrder()!;
    const options: MilkId[] = ['oat', 'banana', 'cow'];
    let pitcher = this.pitchers.find((p) => p.status === 'in_use' && p.orderId === order.id);
    if (!pitcher) {
      pitcher = this.pitchers.find((p) => p.status === 'clean');
      if (!pitcher) {
        this.setMessage('Нет чистого питчера — помой в посудомойке.');
        return;
      }
      pitcher.status = 'in_use';
      pitcher.orderId = order.id;
      pitcher.additive = 'none';
      pitcher.steamed = false;
      pitcher.milk = options[0]!;
    } else {
      const idx = pitcher.milk ? options.indexOf(pitcher.milk) : 0;
      pitcher.milk = options[(idx + 1) % options.length]!;
    }
    this.setMessage(
      `Питчер ${pitcher.id + 1}: ${MILK_LABEL[pitcher.milk!]}. Нужно: ${MILK_LABEL[order.receipt.milk]}.`,
    );
  }

  private cycleAdditiveOnActivePitcher() {
    const pitcher = this.pitchers.find((p) => p.status === 'in_use' && p.orderId === this.activeOrderId);
    if (!pitcher) {
      this.setMessage('Выбери занятый питчер (тап «питчеры» или сначала молоко).');
      return;
    }
    const options: AdditiveId[] = ['none', 'peanut', 'vanilla'];
    const idx = pitcher.additive ? options.indexOf(pitcher.additive) : 0;
    pitcher.additive = options[(idx + 1) % options.length]!;
    this.setMessage(`Питчер ${pitcher.id + 1}: добавка ${pitcher.additive}.`);
  }

  private cyclePitcherFocus() {
    const busy = this.pitchers.filter((p) => p.status === 'in_use');
    if (busy.length === 0) {
      this.setMessage('Нет занятых питчеров.');
      return;
    }
    const idx = busy.findIndex((p) => p.orderId === this.activeOrderId);
    const next = busy[(idx + 1) % busy.length]!;
    if (next.orderId) this.activeOrderId = next.orderId;
    this.setMessage(`Фокус на питчер ${next.id + 1}, заказ #${next.orderId}.`);
  }

  private tapFrother() {
    const pitcher = this.pitchers.find((p) => p.status === 'in_use' && p.orderId === this.activeOrderId);
    if (!pitcher) {
      this.setMessage('Капучинатор: выбери занятый питчер активного заказа.');
      return;
    }
    if (this.cup.pitcherId !== pitcher.id || this.cup.shots === null) {
      this.setMessage('Сначала влей эспрессо в питчер с кофемашины.');
      return;
    }
    pitcher.steamed = true;
    this.setMessage(`Питчер ${pitcher.id + 1}: взбито (v0). Перелив на стойке стаканов.`);
  }

  private cycleCupSize() {
    if (!this.requireActiveOrder()) return;
    const order = this.getActiveOrder()!;
    const sizes: CupSize[] = ['S', 'M', 'L'];
    const idx = this.cup.size ? sizes.indexOf(this.cup.size) : -1;
    const size = sizes[(idx + 1) % sizes.length]!;
    this.cup = { ...this.cup, orderId: order.id, size };
    const pitcher = this.pitchers.find(
      (p) => p.id === this.cup.pitcherId && p.steamed && p.orderId === order.id,
    );
    if (pitcher && this.cup.shots !== null) {
      this.setMessage(`Стакан ${size}. Готов к выдаче — тап по гостю на выдаче.`);
      return;
    }
    this.setMessage(`Стакан ${size}. Дособери напиток по чеку #${order.id}.`);
  }

  private tapDishwasher() {
    const dirty = this.pitchers.find((p) => p.status === 'dirty');
    const washing = this.pitchers.find((p) => p.status === 'washing');
    if (washing) {
      this.setMessage(`Моется питчер ${washing.id + 1}…`);
      return;
    }
    if (!dirty) {
      this.setMessage('Нет грязного питчера.');
      return;
    }
    dirty.status = 'washing';
    dirty.washMs = TIMINGS.dishwasher;
    this.setMessage(`Питчер ${dirty.id + 1} в мойке…`);
  }

  /** After pour to cup — mark pitcher dirty (v0: pour completes at froth + cup size set). */
  markPitcherDirtyAfterPour(pitcherId: number) {
    const p = this.pitchers.find((x) => x.id === pitcherId);
    if (p) {
      p.status = 'dirty';
      p.orderId = null;
      p.milk = null;
      p.additive = null;
      p.steamed = false;
    }
  }

  private guestLeft(order: Order) {
    this.lastReview = 'bad';
    this.setMessage(`Гость #${order.id} ушёл — плохой отзыв.`);
    this.discardOrder(order);
  }

  private discardOrder(order: Order) {
    if (this.cup.orderId === order.id) {
      this.cup = { orderId: null, size: null, shots: null, pitcherId: null };
    }
    for (const p of this.pitchers) {
      if (p.orderId === order.id) {
        p.status = 'dirty';
        p.orderId = null;
        p.milk = null;
        p.additive = null;
        p.steamed = false;
      }
    }
    for (const t of this.taps) {
      if (t.pendingOrderId === order.id) {
        t.status = 'idle';
        t.shots = null;
        t.pendingOrderId = null;
      }
    }
    order.phase = 'left_angry';
    order.pickupSlot = null;
    this.orders = this.orders.filter((o) => o.phase !== 'left_angry');
    if (this.activeOrderId === order.id) this.activeOrderId = null;
  }

  private requireActiveOrder(): boolean {
    if (!this.activeOrderId || !this.getActiveOrder()) {
      this.setMessage('Сначала возьми заказ у кассы или выбери на кассовом аппарате.');
      return false;
    }
    return true;
  }

  private getActiveOrder(): Order | undefined {
    return this.orders.find((o) => o.id === this.activeOrderId && o.phase === 'at_pickup');
  }
}