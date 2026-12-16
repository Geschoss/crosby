import { FROTH_MIN_QUALITY, TIMINGS, TIPS } from '../config.ts';
import { drinkProgress, emptyCup, mismatchReasons } from './cups.ts';
import { MILK_LABEL, randomReceipt } from './content.ts';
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
  FrothSession,
} from './types.ts';

export type GameSnapshot = {
  orders: Order[];
  pitchers: Pitcher[];
  taps: EspressoTap[];
  activeCup: CupDraft | null;
  activeProgress: string[];
  queuedOrders: Order[];
  atCounter: Order | null;
  pickupOrders: Order[];
  activeOrderId: number | null;
  activeReceipt: Receipt | null;
  tips: number;
  lastReview: TipOutcome | null;
  message: string;
  nextOrderId: number;
  frothSession: FrothSession | null;
};

type Listener = () => void;

export class GameState {
  private orders: Order[] = [];
  private pitchers: Pitcher[] = [
    { id: 0, status: 'clean', orderId: null, milk: null, additive: null, steamed: false, frothQuality: null, washMs: 0 },
    { id: 1, status: 'clean', orderId: null, milk: null, additive: null, steamed: false, frothQuality: null, washMs: 0 },
  ];
  private taps: EspressoTap[] = [
    { id: 0, status: 'idle', brewMs: 0, shots: null, pendingOrderId: null },
    { id: 1, status: 'idle', brewMs: 0, shots: null, pendingOrderId: null },
  ];
  private drinksByOrder = new Map<number, CupDraft>();
  private atCounterId: number | null = null;
  private activeOrderId: number | null = null;
  private nextOrderId = 1;
  private tips = 0;
  private lastReview: TipOutcome | null = null;
  private message = 'Тап «Гость» у кассы → Взять / Отменить.';
  private spawnMs = 8_000;
  private frothSession: FrothSession | null = null;
  private listeners = new Set<Listener>();

  constructor() {
    this.spawnGuest();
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

  private cupOf(orderId: number): CupDraft {
    let cup = this.drinksByOrder.get(orderId);
    if (!cup) {
      cup = emptyCup();
      this.drinksByOrder.set(orderId, cup);
    }
    return cup;
  }

  private setCup(orderId: number, cup: CupDraft) {
    this.drinksByOrder.set(orderId, { ...cup });
  }

  private pitcherForCup(cup: CupDraft): Pitcher | undefined {
    if (cup.pitcherId === null) return undefined;
    return this.pitchers.find((x) => x.id === cup.pitcherId);
  }

  private pitcherSteamedForCup(cup: CupDraft, orderId: number): boolean {
    const p = this.pitcherForCup(cup);
    return Boolean(p?.steamed && p.orderId === orderId);
  }

  snapshot(): GameSnapshot {
    const activeOrder = this.activeOrderId
      ? this.orders.find((o) => o.id === this.activeOrderId && o.phase === 'at_pickup')
      : null;
    const queuedOrders = this.orders.filter((o) => o.phase === 'queued');
    const pickupOrders = this.orders.filter((o) => o.phase === 'at_pickup');
    const atCounter = this.atCounterId ? this.orders.find((o) => o.id === this.atCounterId) ?? null : null;
    const activeCup = activeOrder ? this.cupOf(activeOrder.id) : null;
    const pitcher = activeCup ? this.pitcherForCup(activeCup) : undefined;
    const activeProgress =
      activeOrder && activeCup
        ? drinkProgress(
            activeOrder.receipt,
            activeCup,
            this.pitcherSteamedForCup(activeCup, activeOrder.id),
            pitcher?.frothQuality ?? null,
          )
        : [];
    return {
      orders: [...this.orders],
      pitchers: this.pitchers.map((p) => ({ ...p })),
      taps: this.taps.map((t) => ({ ...t })),
      activeCup,
      activeProgress,
      queuedOrders,
      atCounter,
      pickupOrders,
      activeOrderId: this.activeOrderId,
      activeReceipt: activeOrder?.receipt ?? null,
      tips: this.tips,
      lastReview: this.lastReview,
      message: this.message,
      nextOrderId: this.nextOrderId,
      frothSession: this.frothSession ? { ...this.frothSession } : null,
    };
  }

  completeFroth(quality: number) {
    const session = this.frothSession;
    if (!session) return;
    this.frothSession = null;
    const pitcher = this.pitchers.find((p) => p.id === session.pitcherId && p.orderId === session.orderId);
    if (!pitcher) return;
    pitcher.steamed = true;
    pitcher.frothQuality = quality;
    const pct = Math.round(quality * 100);
    this.setMessage(
      quality >= FROTH_MIN_QUALITY
        ? `#${session.orderId}: взбивание ${pct}% — можно перелить.`
        : `#${session.orderId}: взбивание ${pct}% — попробуй ещё раз.`,
    );
    this.notify();
  }

  tick(deltaMs: number) {
    for (const tap of this.taps) {
      if (tap.status === 'brewing') {
        tap.brewMs -= deltaMs;
        if (tap.brewMs <= 0) {
          tap.status = 'ready';
          tap.brewMs = 0;
          this.setMessage(`Кран ${tap.id + 1}: эспрессо готов — забери (заказ #${tap.pendingOrderId}).`);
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
          p.frothQuality = null;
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
      if (queued < 2) {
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
    this.setMessage(`Гость #${order.id} в очереди (${this.orders.filter((o) => o.phase === 'queued').length} в очереди).`);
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

  counterTake() {
    if (this.frothSession) return;
    const guest = this.orders.find((o) => o.id === this.atCounterId && o.phase === 'queued');
    if (!guest) {
      this.setMessage('Сначала выбери гостя у кассы (зона «Гость»).');
      this.notify();
      return;
    }
    const slot = this.freePickupSlot();
    if (slot === null) {
      this.setMessage('Нет свободного места выдачи.');
      this.notify();
      return;
    }
    guest.phase = 'at_pickup';
    guest.pickupSlot = slot;
    guest.waitMs = TIMINGS.guestWaitAtPickup;
    guest.waitInitialMs = TIMINGS.guestWaitAtPickup;
    this.activeOrderId = guest.id;
    this.atCounterId = null;
    this.setCup(guest.id, emptyCup());
    this.setMessage(`Заказ #${guest.id} взят. Чек справа.`);
    this.notify();
  }

  counterCancel() {
    if (this.frothSession) return;
    const guest = this.orders.find((o) => o.id === this.atCounterId && o.phase === 'queued');
    if (!guest) {
      this.setMessage('Некого отменять.');
      this.notify();
      return;
    }
    const id = guest.id;
    this.orders = this.orders.filter((o) => o.id !== id);
    this.atCounterId = this.orders.find((o) => o.phase === 'queued')?.id ?? null;
    this.setMessage(
      this.atCounterId
        ? `Заказ #${id} отменён. Следующий гость — #${this.atCounterId}.`
        : `Заказ #${id} отменён до печати чека.`,
    );
    this.notify();
  }

  handleStation(station: StationId) {
    if (this.frothSession) return;
    switch (station) {
      case 'queue':
        this.tapQueue();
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

  private tapQueue() {
    const queued = this.orders.filter((o) => o.phase === 'queued');
    if (queued.length === 0) {
      this.setMessage('Очередь пуста.');
      return;
    }
    const idx = this.atCounterId ? queued.findIndex((o) => o.id === this.atCounterId) : -1;
    const next = queued[(idx + 1) % queued.length]!;
    this.atCounterId = next.id;
    this.setMessage(`Гость #${next.id} у кассы. Взять заказ или отменить?`);
  }

  private tapRegister() {
    const pickup = this.orders.filter((o) => o.phase === 'at_pickup');
    if (pickup.length === 0) {
      this.setMessage('На кассе нет взятых заказов — только очередь.');
      return;
    }
    const list = pickup.map((o) => `#${o.id}→сл.${(o.pickupSlot ?? 0) + 1}`).join(' ');
    const idx = pickup.findIndex((o) => o.id === this.activeOrderId);
    const next = pickup[(idx + 1) % pickup.length]!;
    this.activeOrderId = next.id;
    this.setMessage(`В работе: ${list}. Выбран #${next.id}.`);
  }

  private tapPickup(slot: 0 | 1 | 2) {
    const order = this.orders.find((o) => o.phase === 'at_pickup' && o.pickupSlot === slot);
    if (!order) {
      this.setMessage(`Выдача ${slot + 1}: пусто.`);
      return;
    }
    this.activeOrderId = order.id;
    const cup = this.cupOf(order.id);
    const steamed = this.pitcherSteamedForCup(cup, order.id);
    const pitcher = this.pitcherForCup(cup);
    const why = mismatchReasons(order.receipt, order.id, cup, steamed, pitcher?.frothQuality ?? null);
    if (pitcher && pitcher.milk !== order.receipt.milk) why.push('молоко');
    if (pitcher && pitcher.additive !== order.receipt.additive) why.push('добавка');
    if (why.length > 0) {
      this.lastReview = 'bad';
      this.setMessage(`Заказ #${order.id}: не сошлось (${why.join(', ')}).`);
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
    if (cup.pitcherId !== null) {
      this.markPitcherDirtyAfterPour(cup.pitcherId);
    }
    this.drinksByOrder.delete(order.id);
    order.phase = 'served';
    order.pickupSlot = null;
    this.orders = this.orders.filter((o) => o.phase !== 'served');
    if (this.activeOrderId === order.id) {
      const remaining = this.orders.find((o) => o.phase === 'at_pickup');
      this.activeOrderId = remaining?.id ?? null;
    }
  }

  private tapMachine(tapId: 0 | 1) {
    const tap = this.taps[tapId]!;
    if (tap.status === 'ready') {
      this.pourEspressoFromTap(tap);
      return;
    }
    if (tap.status === 'brewing') {
      this.setMessage(`Кран ${tapId + 1} ещё варит…`);
      return;
    }
    if (!this.requireActiveOrder()) return;
    const order = this.getActiveOrder()!;
    tap.status = 'brewing';
    tap.brewMs = TIMINGS.espressoBrew;
    tap.shots = order.receipt.shots;
    tap.pendingOrderId = order.id;
    this.setMessage(`Кран ${tapId + 1}: варка для #${order.id} (${order.receipt.shots} shots)…`);
  }

  private pourEspressoFromTap(tap: EspressoTap) {
    if (!tap.pendingOrderId || tap.shots === null) return;
    const orderId = tap.pendingOrderId;
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) {
      tap.status = 'idle';
      tap.shots = null;
      tap.pendingOrderId = null;
      return;
    }
    const pitcher = this.pitchers.find((p) => p.status === 'in_use' && p.orderId === orderId && !p.steamed);
    if (!pitcher) {
      this.setMessage(`Для #${orderId}: сначала займи питчер молоком.`);
      return;
    }
    const cup = this.cupOf(orderId);
    if (cup.shots !== null) {
      this.setMessage(`Для #${orderId} эспрессо уже в питчере.`);
      return;
    }
    this.setCup(orderId, {
      orderId,
      size: cup.size,
      shots: tap.shots,
      pitcherId: pitcher.id,
      poured: false,
    });
    this.activeOrderId = orderId;
    const poured = tap.shots;
    tap.status = 'idle';
    tap.shots = null;
    tap.pendingOrderId = null;
    this.setMessage(`#${orderId}: эспрессо (${poured}) → питчер ${pitcher.id + 1}. Капучинатор.`);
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
      `#${order.id} питчер ${pitcher.id + 1}: ${MILK_LABEL[pitcher.milk!]} (нужно ${MILK_LABEL[order.receipt.milk]}).`,
    );
  }

  private cycleAdditiveOnActivePitcher() {
    if (!this.requireActiveOrder()) return;
    const pitcher = this.pitchers.find((p) => p.status === 'in_use' && p.orderId === this.activeOrderId);
    if (!pitcher) {
      this.setMessage('Сначала молоко в питчер для активного заказа.');
      return;
    }
    const options: AdditiveId[] = ['none', 'peanut', 'vanilla'];
    const idx = pitcher.additive ? options.indexOf(pitcher.additive) : 0;
    pitcher.additive = options[(idx + 1) % options.length]!;
    this.setMessage(`#${this.activeOrderId} питчер ${pitcher.id + 1}: ${pitcher.additive}.`);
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
    this.setMessage(`Фокус: питчер ${next.id + 1}, заказ #${next.orderId}.`);
  }

  private tapFrother() {
    if (!this.requireActiveOrder()) return;
    const order = this.getActiveOrder()!;
    const orderId = order.id;
    const cup = this.cupOf(orderId);
    if (cup.poured) {
      this.setMessage('Напиток уже в стакане — взбить заново нельзя.');
      return;
    }
    const pitcher = this.pitchers.find((p) => p.status === 'in_use' && p.orderId === orderId);
    if (!pitcher) {
      this.setMessage('Капучинатор: нет питчера для активного заказа.');
      return;
    }
    if (cup.pitcherId !== pitcher.id || cup.shots === null) {
      this.setMessage('Сначала влей эспрессо в этот питчер с кофемашины.');
      return;
    }
    this.frothSession = { orderId, pitcherId: pitcher.id, temp: order.receipt.temp };
  }

  private cycleCupSize() {
    if (!this.requireActiveOrder()) return;
    const order = this.getActiveOrder()!;
    const orderId = order.id;
    const cup = this.cupOf(orderId);
    if (cup.poured) {
      this.setMessage(`#${orderId}: напиток уже в стакане. Отнеси на выдачу.`);
      return;
    }
    const pitcher = this.pitchers.find((p) => p.id === cup.pitcherId && p.steamed && p.orderId === orderId);
    if (pitcher && cup.shots !== null && cup.size !== null) {
      this.setCup(orderId, { ...cup, orderId, poured: true });
      this.setMessage(`#${orderId}: перелито в ${cup.size}. Выдача сл.${(order.pickupSlot ?? 0) + 1}.`);
      return;
    }
    const sizes: CupSize[] = ['S', 'M', 'L'];
    const idx = cup.size ? sizes.indexOf(cup.size) : -1;
    const size = sizes[(idx + 1) % sizes.length]!;
    this.setCup(orderId, { ...cup, orderId, size, poured: false });
    this.setMessage(
      pitcher && cup.shots !== null
        ? `#${orderId}: стакан ${size} — тап снова для перелива.`
        : `#${orderId}: стакан ${size}. Дособери по чеку.`,
    );
  }

  private tapDishwasher() {
    const washing = this.pitchers.find((p) => p.status === 'washing');
    if (washing) {
      this.setMessage(`Моется питчер ${washing.id + 1}…`);
      return;
    }
    const dirty = this.pitchers.find((p) => p.status === 'dirty');
    if (!dirty) {
      this.setMessage('Нет грязного питчера.');
      return;
    }
    dirty.status = 'washing';
    dirty.washMs = TIMINGS.dishwasher;
    this.setMessage(`Питчер ${dirty.id + 1} в мойке…`);
  }

  private markPitcherDirtyAfterPour(pitcherId: number) {
    const p = this.pitchers.find((x) => x.id === pitcherId);
    if (p) {
      p.status = 'dirty';
      p.orderId = null;
      p.milk = null;
      p.additive = null;
      p.steamed = false;
      p.frothQuality = null;
    }
  }

  private guestLeft(order: Order) {
    this.lastReview = 'bad';
    this.setMessage(`Гость #${order.id} ушёл — плохой отзыв.`);
    this.discardOrder(order);
  }

  private discardOrder(order: Order) {
    if (this.frothSession?.orderId === order.id) this.frothSession = null;
    this.drinksByOrder.delete(order.id);
    for (const p of this.pitchers) {
      if (p.orderId === order.id) {
        p.status = 'dirty';
        p.orderId = null;
        p.milk = null;
        p.additive = null;
        p.steamed = false;
        p.frothQuality = null;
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
    if (this.activeOrderId === order.id) {
      const remaining = this.orders.find((o) => o.phase === 'at_pickup');
      this.activeOrderId = remaining?.id ?? null;
    }
  }

  private requireActiveOrder(): boolean {
    if (!this.activeOrderId || !this.getActiveOrder()) {
      this.setMessage('Возьми заказ у кассы или выбери на кассовом аппарате.');
      return false;
    }
    return true;
  }

  private getActiveOrder(): Order | undefined {
    return this.orders.find((o) => o.id === this.activeOrderId && o.phase === 'at_pickup');
  }
}