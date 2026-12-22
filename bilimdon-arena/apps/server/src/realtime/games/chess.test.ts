import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { chessGame } from './chess';

/** Oq piyoda a7 da, b8 bo'sh emas — a8 ga yurganda aylanadi */
const PROMO_FEN = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';

describe('shaxmat: piyodani aylantirish', () => {
  for (const [p, piece] of [['n', 'n'], ['r', 'r'], ['b', 'b'], ['q', 'q'], [undefined, 'q'], ['k', 'q']] as const) {
    it(`promotion=${p ?? 'yo\'q'} → ${piece}`, () => {
      const s = { ...chessGame.init(0), fen: PROMO_FEN, pgn: `[SetUp "1"]\n[FEN "${PROMO_FEN}"]\n\n*`, turnStartedAt: 0 };
      const next = chessGame.applyMove(s, 0, { from: 'a7', to: 'a8', promotion: p }, 1000);
      expect(new Chess(next.fen).get('a8')).toEqual({ type: piece, color: 'w' });
    });
  }
});
