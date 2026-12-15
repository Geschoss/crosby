/** Logical portrait resolution (scaled with Phaser FIT). */
export const GAME_WIDTH = 390;
export const GAME_HEIGHT = 844;

/** Milliseconds (real time). */
export const TIMINGS = {
  espressoBrew: 4_500,
  dishwasher: 4_500,
  guestWaitAtPickup: 45_000,
  guestSpawnInterval: 18_000,
} as const;

export const TIPS = {
  goodThreshold: 0.5,
} as const;