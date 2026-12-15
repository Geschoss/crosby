import type { AdditiveId, CupSize, MilkId, Receipt, ShotCount, TempId } from './types.ts';

export const MILK_LABEL: Record<MilkId, string> = {
  oat: 'овсяное',
  banana: 'банановое',
  cow: 'коровье',
};

export const ADDITIVE_LABEL: Record<AdditiveId, string> = {
  peanut: 'арахисовая паста',
  vanilla: 'ванильный сироп',
  none: 'без добавки',
};

export const CUP_LABEL: Record<CupSize, string> = {
  S: 'S',
  M: 'M',
  L: 'L',
};

export const TEMP_LABEL: Record<TempId, string> = {
  hot: 'горячее',
  warm: 'тёплое',
};

const MILKS: MilkId[] = ['oat', 'banana', 'cow'];
const ADDITIVES: AdditiveId[] = ['peanut', 'vanilla', 'none'];
const CUPS: CupSize[] = ['S', 'M', 'L'];
const TEMPS: TempId[] = ['hot', 'warm'];
const SHOTS: ShotCount[] = [1, 2, 3];

export function randomReceipt(rng: () => number = Math.random): Receipt {
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)]!;
  return {
    shots: pick(SHOTS),
    milk: pick(MILKS),
    additive: pick(ADDITIVES),
    cup: pick(CUPS),
    temp: pick(TEMPS),
  };
}

export function formatReceipt(r: Receipt): string {
  return [
    `Эспрессо: ${r.shots}`,
    `Молоко: ${MILK_LABEL[r.milk]}`,
    `Добавка: ${ADDITIVE_LABEL[r.additive]}`,
    `Стакан: ${CUP_LABEL[r.cup]}`,
    `Темп.: ${TEMP_LABEL[r.temp]}`,
    'Эспрессо → в питчер',
  ].join('\n');
}