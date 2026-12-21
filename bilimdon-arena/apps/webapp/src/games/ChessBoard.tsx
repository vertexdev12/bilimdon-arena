import { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';

const GLYPH: Record<string, string> = { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' };
const FILES = 'abcdefgh';

/** Shaxmat taxtasi: bosib tanlash, qonuniy yurishlar nuqtalar bilan. Qoidalarni server ham tekshiradi. */
export function ChessBoard({ fen, flipped, canMove, lastMove, onMove }: {
  fen: string; flipped: boolean; canMove: boolean; lastMove?: { from: string; to: string }; onMove: (from: string, to: string) => void;
}) {
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [sel, setSel] = useState<Square | null>(null);
  const targets = useMemo(() => new Set(sel ? chess.moves({ square: sel, verbose: true }).map((m) => m.to) : []), [sel, chess]);
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [...FILES].reverse() : [...FILES];

  const click = (sq: Square) => {
    if (!canMove) return;
    const p = chess.get(sq);
    if (sel && targets.has(sq)) { onMove(sel, sq); setSel(null); return; }
    setSel(p && p.color === chess.turn() ? sq : null);
  };

  return (
    <div className="chess" role="grid" aria-label="Shaxmat taxtasi">
      {ranks.map((r) => files.map((f) => {
        const sq = `${f}${r}` as Square;
        const p = chess.get(sq);
        const dark = (FILES.indexOf(f) + r) % 2 === 1;
        const cls = ['sq', dark ? 'd' : 'l', sel === sq ? 'sel' : '', lastMove && (lastMove.from === sq || lastMove.to === sq) ? 'last' : '',
          p?.type === 'k' && p.color === chess.turn() && chess.inCheck() ? 'check' : ''].join(' ');
        return (
          <button key={sq} className={cls} onClick={() => click(sq)} aria-label={p ? `${sq} ${p.color === 'w' ? 'oq' : 'qora'} ${p.type}` : sq}>
            {p && <span className={`pc ${p.color}`}>{GLYPH[p.type]}{'\uFE0E'}</span>}
            {targets.has(sq) && <i className={p ? 'cap' : 'dot'} />}
          </button>
        );
      }))}
    </div>
  );
}
