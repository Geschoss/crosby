import { FROTH_MIN_QUALITY } from '../config.ts';
import type { CupDraft, Receipt } from './types.ts';

export function emptyCup(): CupDraft {
  return { orderId: null, size: null, shots: null, pitcherId: null, poured: false };
}

export function drinkProgress(
  receipt: Receipt,
  cup: CupDraft,
  steamed: boolean,
  frothQuality: number | null,
): string[] {
  const lines: string[] = [];
  lines.push(cup.pitcherId !== null ? '✓ питчер' : '○ питчер');
  lines.push(cup.shots === receipt.shots ? `✓ ${receipt.shots} shots` : `○ shots (нужно ${receipt.shots})`);
  if (steamed && frothQuality !== null) {
    const q = Math.round(frothQuality * 100);
    lines.push(`${frothQuality >= FROTH_MIN_QUALITY ? '✓' : '○'} взбивание ${q}%`);
  } else {
    lines.push('○ капучинатор');
  }
  lines.push(cup.size === receipt.cup ? `✓ стакан ${receipt.cup}` : `○ стакан ${receipt.cup}`);
  lines.push(cup.poured ? '✓ перелив' : '○ перелив');
  return lines;
}

export function mismatchReasons(
  receipt: Receipt,
  orderId: number,
  cup: CupDraft,
  steamed: boolean,
  frothQuality: number | null,
): string[] {
  const why: string[] = [];
  if (cup.orderId !== orderId) why.push('стакан не привязан к заказу');
  if (!cup.poured) why.push('не перелито');
  if (cup.size !== receipt.cup) why.push('размер стакана');
  if (cup.shots !== receipt.shots) why.push('порции эспрессо');
  if (cup.pitcherId === null) why.push('нет питчера');
  if (!steamed) why.push('не взбито');
  if (frothQuality !== null && frothQuality < FROTH_MIN_QUALITY) why.push('качество взбивания');
  return why;
}