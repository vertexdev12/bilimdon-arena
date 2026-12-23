import { boardVars, useSkin } from '../lib/skins';
import { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';

const GLYPH: Record<string, string> = { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' };
export type Promotion = 'q' | 'r' | 'b' | 'n';
const PROMO: [Promotion, string][] = [['q', 'Farzin'], ['r', 'Ruh'], ['b', 'Fil'], ['n', 'Ot']];
const FILES = 'abcdefgh';

/** Shaxmat taxtasi: bosib tanlash, qonuniy yurishlar nuqtalar bilan. Qoidalarni server ham tekshiradi. */
export function ChessBoard({ fen, flipped, canMove, lastMove, onMove }: {
  fen: string; flipped: boolean; canMove: boolean; lastMove?: { from: string; to: string }; onMove: (from: string, to: string, promotion?: Promotion) => void;
}) {
  const skin = useSkin('shaxmat');
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [sel, setSel] = useState<Square | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const legal = useMemo(() => (sel ? chess.moves({ square: sel, verbose: true }) : []), [sel, chess]);
  const targets = useMemo(() => new Set(legal.map((m) => m.to)), [legal]);
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [...FILES].reverse() : [...FILES];

  const click = (sq: Square) => {
    if (!canMove) return;
    const p = chess.get(sq);
    if (sel && targets.has(sq)) {
      // Piyoda oxirgi qatorga yetdi — qaysi donaga aylanishini o'yinchi tanlaydi
      if (legal.some((m) => m.to === sq && m.promotion)) setPromo({ from: sel, to: sq });
      else onMove(sel, sq);
      setSel(null);
      return;
    }
    setSel(p && p.color === chess.turn() ? sq : null);
  };

  const color = chess.turn();
  return (
    <div className="chess-wrap">
    {promo && (
      <div className="promo" role="dialog" aria-label="Piyoda qaysi donaga aylansin?">
        <p>Piyoda qaysi donaga aylansin?</p>
        <div className="promo-row">
          {PROMO.map(([p, label]) => (
            <button key={p} className="promo-btn" onClick={() => { onMove(promo.from, promo.to, p); setPromo(null); }} aria-label={label}>
              <span className={`pc ${color}`}>{GLYPH[p]}{'\uFE0E'}</span><small>{label}</small>
            </button>
          ))}
        </div>
        <button className="btn ghost small" onClick={() => setPromo(null)}>Bekor qilish</button>
      </div>
    )}
    <div className="chess" role="grid" aria-label="Shaxmat taxtasi" style={boardVars(skin)}>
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
    </div>
  );
}
