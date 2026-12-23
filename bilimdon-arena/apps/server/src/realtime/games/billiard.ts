import { billiardInitial, billiardShoot, type BilliardPosition } from '@bilimdon/shared';
import type { RealtimeGame } from '../types';

export interface BilliardState extends BilliardPosition {
  /** har bir zarba uchun vaqt; o'tib ketsa — mag'lubiyat (o'yin cho'zilib qolmasin) */
  shotMs: number;
  turnStartedAt: number | null;
}
export interface BilliardPublicState extends BilliardPosition { shotMs: number; leftMs: number | null }

/** Animatsiya davomida (≈3 s) keyingi o'yinchining vaqti yemasin */
const ANIM_GRACE_MS = 4_000;
const SHOT_MS = 60_000;

export const billiardGame: RealtimeGame<BilliardState> = {
  slug: 'billiard',
  seats: 2,
  init: () => ({ ...billiardInitial(), shotMs: SHOT_MS, turnStartedAt: null }),
  start: (s, now) => ({ ...s, turnStartedAt: now }),

  applyMove(state, seat, move, now) {
    const m = move as { angle?: unknown; power?: unknown };
    if (typeof m?.angle !== 'number' || typeof m?.power !== 'number') throw new Error("Noto'g'ri zarba");
    const next = billiardShoot(state, seat as 0 | 1, m.angle, m.power);
    return { ...state, ...next, turnStartedAt: now + ANIM_GRACE_MS };
  },

  outcome: (s) => (s.winner === null ? null : { winnerSeat: s.winner, reason: 'normal' }),

  checkTimeout(s, now) {
    if (s.turnStartedAt == null || s.winner !== null) return null;
    return now - s.turnStartedAt > s.shotMs ? { winnerSeat: 1 - s.turn, reason: 'timeout' } : null;
  },

  publicState: (s, now): BilliardPublicState => {
    const { turnStartedAt, ...pub } = s;
    return { ...pub, leftMs: turnStartedAt == null ? null : Math.max(0, s.shotMs - Math.max(0, now - turnStartedAt)) };
  },
  onFinish: (s) => ({ ...s, turnStartedAt: null }),
};
