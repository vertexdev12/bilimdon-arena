import type { Standing } from './types';

export const POINTS_PER_CORRECT = 10;
export const PODIUM_BONUS = [15, 10, 5] as const;

export interface Tally { userId: number; name: string; correct: number; totalMs: number }

/** Reyting: ko'p to'g'ri javob → yuqorida; teng bo'lsa — tezroq javob bergan. 1–3 o'ringa bonus (kamida 1 ta to'g'ri bo'lsa). */
export function rankPlayers(tallies: Tally[]): Standing[] {
  return tallies
    .slice()
    .sort((a, b) => b.correct - a.correct || a.totalMs - b.totalMs)
    .map((t, i) => ({
      ...t,
      place: i + 1,
      points: t.correct * POINTS_PER_CORRECT + (t.correct > 0 ? PODIUM_BONUS[i] ?? 0 : 0),
    }));
}
