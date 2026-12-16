export type ShotCount = 1 | 2 | 3;
export type CupSize = 'S' | 'M' | 'L';
export type MilkId = 'oat' | 'banana' | 'cow';
export type AdditiveId = 'peanut' | 'vanilla' | 'none';
export type TempId = 'hot' | 'warm';

export type Receipt = {
  shots: ShotCount;
  milk: MilkId;
  additive: AdditiveId;
  cup: CupSize;
  temp: TempId;
};

export type OrderPhase =
  | 'queued'
  | 'at_pickup'
  | 'served'
  | 'left_angry';

export type Order = {
  id: number;
  receipt: Receipt;
  phase: OrderPhase;
  pickupSlot: number | null;
  /** Ms left at pickup; only counts down in `at_pickup`. */
  waitMs: number;
  waitInitialMs: number;
};

export type PitcherStatus = 'clean' | 'in_use' | 'dirty' | 'washing';

export type Pitcher = {
  id: number;
  status: PitcherStatus;
  orderId: number | null;
  milk: MilkId | null;
  additive: AdditiveId | null;
  steamed: boolean;
  /** 0–1 after froth mini-game; null if not steamed yet. */
  frothQuality: number | null;
  washMs: number;
};

export type FrothSession = {
  orderId: number;
  pitcherId: number;
  temp: TempId;
};

export type TapStatus = 'idle' | 'brewing' | 'ready';

export type EspressoTap = {
  id: number;
  status: TapStatus;
  brewMs: number;
  shots: ShotCount | null;
  /** Set when player picks tap slot; must match order when pouring. */
  pendingOrderId: number | null;
};

export type CupDraft = {
  orderId: number | null;
  size: CupSize | null;
  shots: ShotCount | null;
  pitcherId: number | null;
  /** Set after explicit pour at cup station. */
  poured: boolean;
};

export type TipOutcome = 'bad' | 'neutral' | 'good';

export type StationId =
  | 'register'
  | 'pickup0'
  | 'pickup1'
  | 'pickup2'
  | 'machine0'
  | 'machine1'
  | 'fridge'
  | 'cabinet'
  | 'pitchers'
  | 'frother'
  | 'cups'
  | 'dishwasher'
  | 'queue';