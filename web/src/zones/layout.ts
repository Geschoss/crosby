import type { StationId } from '../game/types.ts';

export type ZoneDef = {
  id: StationId;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
};

/** Grey-box layout for portrait hall (v0). */
export const ZONES: ZoneDef[] = [
  { id: 'machine0', label: 'Кран 1', x: 24, y: 72, w: 150, h: 64, color: 0x5c534a },
  { id: 'machine1', label: 'Кран 2', x: 216, y: 72, w: 150, h: 64, color: 0x5c534a },
  { id: 'frother', label: 'Капучинатор', x: 120, y: 148, w: 150, h: 56, color: 0x6b6358 },
  { id: 'fridge', label: 'Холодильник', x: 16, y: 220, w: 100, h: 88, color: 0x4a6d8c },
  { id: 'pitchers', label: 'Питчеры', x: 128, y: 220, w: 80, h: 88, color: 0x7a7268 },
  { id: 'cabinet', label: 'Шкаф', x: 220, y: 220, w: 72, h: 88, color: 0x8b7355 },
  { id: 'cups', label: 'Стаканы', x: 304, y: 220, w: 70, h: 88, color: 0x9a8f82 },
  { id: 'dishwasher', label: 'Мойка', x: 296, y: 320, w: 80, h: 72, color: 0x556677 },
  { id: 'queue', label: 'Гость\n(касса)', x: 40, y: 560, w: 120, h: 72, color: 0x8fbc8f },
  { id: 'register', label: 'Касса', x: 168, y: 560, w: 120, h: 72, color: 0xc4a574 },
  { id: 'pickup0', label: 'Выдача 1', x: 24, y: 660, w: 105, h: 64, color: 0xa89080 },
  { id: 'pickup1', label: 'Выдача 2', x: 142, y: 660, w: 105, h: 64, color: 0xa89080 },
  { id: 'pickup2', label: 'Выдача 3', x: 260, y: 660, w: 105, h: 64, color: 0xa89080 },
];