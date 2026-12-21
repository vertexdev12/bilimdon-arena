import { xoInitial, xoMove, type XoState } from '@bilimdon/shared';
import type { RealtimeGame } from '../types';

export const xoGame: RealtimeGame<XoState> = {
  slug: 'xo',
  seats: 2,
  init: () => xoInitial(),
  applyMove(state, seat, move) {
    const cell = (move as { cell?: unknown })?.cell;
    if (typeof cell !== 'number') throw new Error("Noto'g'ri yurish");
    return xoMove(state, cell, seat === 0 ? 'X' : 'O');
  },
  outcome(state) {
    if (!state.winner) return null;
    if (state.winner === 'draw') return { winnerSeat: null, reason: 'normal' };
    return { winnerSeat: state.winner === 'X' ? 0 : 1, reason: 'normal' };
  },
  publicState: (s) => s,
};
