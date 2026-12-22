import { Chess } from 'chess.js';
import type { ChessPublicState } from '@bilimdon/shared';
import type { RealtimeGame } from '../types';

export interface ChessState {
  pgn: string;
  fen: string;
  clocksMs: [number, number]; // [oq, qora]
  incrementMs: number;
  turnStartedAt: number | null; // null = soat hali yurmayapti
  lastMove?: { from: string; to: string; san: string };
}

const DEFAULT_TIME_MS = 5 * 60_000;
const DEFAULT_INC_MS = 3_000;

const load = (s: ChessState) => {
  const c = new Chess();
  if (s.pgn) c.loadPgn(s.pgn);
  return c;
};

const remaining = (s: ChessState, now: number): [number, number] => {
  const c: [number, number] = [...s.clocksMs];
  if (s.turnStartedAt != null) {
    const seat = s.fen.split(' ')[1] === 'w' ? 0 : 1;
    c[seat] = Math.max(0, c[seat] - (now - s.turnStartedAt));
  }
  return c;
};

export const chessGame: RealtimeGame<ChessState> = {
  slug: 'shaxmat',
  seats: 2,
  init: () => ({ pgn: '', fen: new Chess().fen(), clocksMs: [DEFAULT_TIME_MS, DEFAULT_TIME_MS], incrementMs: DEFAULT_INC_MS, turnStartedAt: null }),
  start: (s, now) => ({ ...s, turnStartedAt: now }),

  applyMove(state, seat, move, now) {
    const c = load(state);
    const turnSeat = c.turn() === 'w' ? 0 : 1;
    if (seat !== turnSeat) throw new Error('Sizning navbatingiz emas');
    const clocks = remaining(state, now);
    if (clocks[seat] <= 0) throw new Error('Vaqt tugagan');
    const m = move as { from?: string; to?: string; promotion?: string };
    if (!m?.from || !m?.to) throw new Error("Noto'g'ri yurish");
    // Piyoda oxirgi qatorga yetsa — o'yinchi tanlagan dona (farzin, ruh, fil, ot)
    const promotion = (['q', 'r', 'b', 'n'] as const).find((p) => p === m.promotion) ?? 'q';
    let res;
    try {
      res = c.move({ from: m.from, to: m.to, promotion });
    } catch {
      throw new Error('Qoidaga zid yurish');
    }
    clocks[seat] += state.incrementMs;
    return { ...state, pgn: c.pgn(), fen: c.fen(), clocksMs: clocks, turnStartedAt: now, lastMove: { from: res.from, to: res.to, san: res.san } };
  },

  outcome(state) {
    const c = load(state);
    if (c.isCheckmate()) return { winnerSeat: c.turn() === 'w' ? 1 : 0, reason: 'normal' };
    if (c.isDraw() || c.isStalemate() || c.isThreefoldRepetition() || c.isInsufficientMaterial()) return { winnerSeat: null, reason: 'normal' };
    return null;
  },

  checkTimeout(state, now) {
    if (state.turnStartedAt == null) return null;
    const clocks = remaining(state, now);
    const seat = state.fen.split(' ')[1] === 'w' ? 0 : 1;
    return clocks[seat] <= 0 ? { winnerSeat: 1 - seat, reason: 'timeout' } : null;
  },

  publicState(state, now): ChessPublicState {
    const c = load(state);
    return { fen: state.fen, pgn: state.pgn, turn: c.turn(), clocksMs: remaining(state, now), lastMove: state.lastMove, inCheck: c.inCheck() };
  },

  onFinish: (s, _o) => ({ ...s, clocksMs: remaining(s, Date.now()), turnStartedAt: null }),
};
