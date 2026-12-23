import { boardVars, useSkin } from '../lib/skins';
import { useMemo, useState } from 'react';
import { draughtsMoves, squareName, type DraughtsMove, type DraughtsPosition } from '@bilimdon/shared';

/**
 * Shashka taxtasi. Donani bosing — u bora oladigan kataklar ko'rinadi; ketma-ket urishda har bir sakrashni bosib boriladi.
 * Urish majburiy: urish bo'lsa faqat ura oladigan donalar yonadi. Qoidalarni server ham tekshiradi.
 */
export function DraughtsBoard({ pos, flipped, canMove, lastMove, onMove }: {
  pos: DraughtsPosition; flipped: boolean; canMove: boolean; lastMove?: DraughtsMove; onMove: (path: number[]) => void;
}) {
  const skin = useSkin('shashka');
  const moves = useMemo(() => (canMove ? draughtsMoves(pos) : []), [pos, canMove]);
  const [prefix, setPrefix] = useState<number[]>([]);
  const matching = moves.filter((m) => prefix.every((x, i) => m.path[i] === x));
  const movable = new Set(moves.map((m) => m.path[0]!));
  const next = new Set(prefix.length ? matching.map((m) => m.path[prefix.length]).filter((x): x is number => x !== undefined) : []);
  const mustCapture = moves.some((m) => m.captured.length > 0);
  const capturedSoFar = new Set(prefix.length > 1 ? matching[0]?.captured.slice(0, prefix.length - 1) : []);
  const last = new Set(lastMove ? [lastMove.path[0]!, lastMove.path[lastMove.path.length - 1]!] : []);

  const click = (i: number) => {
    if (!canMove) return;
    if (prefix.length && next.has(i)) {
      const p = [...prefix, i];
      const done = moves.find((m) => m.path.length === p.length && m.path.every((x, k) => x === p[k]));
      if (done) { setPrefix([]); onMove(p); } else setPrefix(p);
      return;
    }
    setPrefix(movable.has(i) ? [i] : []);
  };

  const order = Array.from({ length: 64 }, (_, k) => (flipped ? 63 - k : k));
  return (
    <div className="chess-wrap">
      <div className="chess draughts" role="grid" aria-label="Shashka taxtasi" style={boardVars(skin)}>
        {order.map((i) => {
          const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
          const p = pos.board[i]!;
          const cls = ['sq', dark ? 'd' : 'l', prefix[prefix.length - 1] === i ? 'sel' : '', prefix.includes(i) && prefix[prefix.length - 1] !== i ? 'trail' : '', last.has(i) ? 'last' : '', !prefix.length && movable.has(i) && mustCapture ? 'must' : ''].filter(Boolean).join(' ');
          return (
            <button key={i} className={cls} onClick={() => click(i)} aria-label={`${squareName(i)}${p !== '.' ? `, ${p.toLowerCase() === 'w' ? 'oq' : 'qora'}${p === p.toUpperCase() ? ' damka' : ''}` : ''}`}>
              {p !== '.' && (
                <span className={`man ${p.toLowerCase() === 'w' ? 'white' : 'black'} ${capturedSoFar.has(i) ? 'taken' : ''}`}>
                  {p === p.toUpperCase() && <span className="crown" aria-hidden>♛</span>}
                </span>
              )}
              {next.has(i) && <span className="dot" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
