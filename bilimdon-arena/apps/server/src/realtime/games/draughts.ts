import { draughtsApply, draughtsInitial, draughtsResult, type DraughtsMove, type DraughtsPosition, type DraughtsPublicState } from '@bilimdon/shared';
import type { RealtimeGame } from '../types';

export interface DraughtsState extends DraughtsPosition {
  clocksMs: [number, number]; // [oq, qora]
  incrementMs: number;
  turnStartedAt: number | null;
  lastMove?: DraughtsMove;
}

const TIME_MS = 5 * 60_000;
const INC_MS = 3_000;
const seatOf = (s: DraughtsPosition) => (s.turn === 'w' ? 0 : 1);

const remaining = (s: DraughtsState, now: number): [number, number] => {
  const c: [number, number] = [...s.clocksMs];
  if (s.turnStartedAt != null) c[seatOf(s)] = Math.max(0, c[seatOf(s)] - (now - s.turnStartedAt));
  return c;
};

export const draughtsGame: RealtimeGame<DraughtsState> = {
  slug: 'shashka',
  seats: 2,
  init: () => ({ ...draughtsInitial(), clocksMs: [TIME_MS, TIME_MS], incrementMs: INC_MS, turnStartedAt: null }),
  start: (s, now) => ({ ...s, turnStartedAt: now }),

  applyMove(state, seat, move, now) {
    if (seat !== seatOf(state)) throw new Error('Sizning navbatingiz emas');
    const clocks = remaining(state, now);
    if (clocks[seat] <= 0) throw new Error('Vaqt tugagan');
    const path = (move as { path?: unknown })?.path;
    if (!Array.isArray(path) || path.length < 2 || path.length > 20 || !path.every((x) => Number.isInteger(x) && x >= 0 && x < 64)) throw new Error("Noto'g'ri yurish");
    const r = draughtsApply(state, path as number[]);
    clocks[seat] += state.incrementMs;
    return { ...state, ...r.pos, clocksMs: clocks, turnStartedAt: now, lastMove: r.move };
  },

  outcome(state) {
    const r = draughtsResult(state);
    if (!r) return null;
    return { winnerSeat: r === 'draw' ? null : r === 'w' ? 0 : 1, reason: 'normal' };
  },

  checkTimeout(state, now) {
    if (state.turnStartedAt == null) return null;
    return remaining(state, now)[seatOf(state)] <= 0 ? { winnerSeat: 1 - seatOf(state), reason: 'timeout' } : null;
  },

  publicState: (s, now): DraughtsPublicState => ({ board: s.board, turn: s.turn, quiet: s.quiet, clocksMs: remaining(s, now), lastMove: s.lastMove }),
  onFinish: (s) => ({ ...s, clocksMs: remaining(s, Date.now()), turnStartedAt: null }),
};
