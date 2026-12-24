import { COLS } from './schema.js';

export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const isFree = (r, boxes, skip) => r.x >= 0 && r.y >= 0 && r.x + r.w <= COLS && !boxes.some((b) => b.id !== skip && overlaps(r, b));

/** İstenen konuma en yakın boş yeri bulur. */
export function nearestFree(r, boxes, skip) {
  const bottom = boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);
  let best = null;
  for (let y = 0; y <= Math.max(bottom, r.y); y++) {
    for (let x = 0; x + r.w <= COLS; x++) {
      const c = { ...r, x, y };
      const d = (x - r.x) ** 2 + (y - r.y) ** 2;
      if ((!best || d < best.d) && isFree(c, boxes, skip)) best = { x, y, d };
    }
  }
  return { x: best.x, y: best.y };
}

/** Yeni kutu için soldan sağa, yukarıdan aşağıya ilk boş yer. */
export function firstFree({ w, h }, boxes) {
  for (let y = 0; ; y++) for (let x = 0; x + w <= COLS; x++) if (isFree({ x, y, w, h }, boxes)) return { x, y };
}
