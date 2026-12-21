import type { XoState } from '@bilimdon/shared';

export function XoBoard({ state, canMove, onMove }: { state: XoState; canMove: boolean; onMove: (cell: number) => void }) {
  return (
    <div className="xo" role="grid" aria-label="X-O taxtasi">
      {state.board.map((c, i) => (
        <button key={i} role="gridcell" className={`xo-cell ${c ?? ''} ${state.line?.includes(i) ? 'win' : ''}`}
          disabled={!canMove || !!c || !!state.winner} onClick={() => onMove(i)} aria-label={c ? `${i + 1}: ${c}` : `${i + 1}: bo'sh`}>
          {c}
        </button>
      ))}
    </div>
  );
}
