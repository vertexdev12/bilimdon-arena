/** Quiz/chat o'yinlari uchun ball hisoblash — faqat serverda chaqiriladi. */
export interface AnswerScoreInput {
  correct: boolean;
  /** savol yuborilgandan javobgacha ms */
  elapsedMs: number;
  /** savol taymeri ms (8000–12000) */
  limitMs: number;
  /** shu savolga to'g'ri javob bergan nechanchi o'yinchi (0 = birinchi) */
  rank: number;
}

export const BASE_POINTS = 100;
export const MAX_SPEED_BONUS = 50;
export const FIRST_ANSWER_BONUS = 20;

export function scoreAnswer({ correct, elapsedMs, limitMs, rank }: AnswerScoreInput): number {
  if (!correct || elapsedMs < 0 || elapsedMs > limitMs) return 0;
  const speed = Math.round(MAX_SPEED_BONUS * (1 - elapsedMs / limitMs));
  return BASE_POINTS + Math.max(0, speed) + (rank === 0 ? FIRST_ANSWER_BONUS : 0);
}

/** O'yin ballaridan tanga: 10 ball = 1 tanga, kunlik limit bilan (farm qilishga qarshi). */
export function pointsToCoins(points: number, earnedToday: number, dailyCap = 500): number {
  const coins = Math.floor(Math.max(0, points) / 10);
  return Math.max(0, Math.min(coins, dailyCap - earnedToday));
}

/** Oddiy Elo (shaxmat, xo, duellar uchun). */
export function eloUpdate(ra: number, rb: number, scoreA: 0 | 0.5 | 1, k = 24): [number, number] {
  const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
  const da = Math.round(k * (scoreA - ea));
  return [ra + da, rb - da];
}
