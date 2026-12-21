/** X-O dvigateli — sof funksiyalar; server avtoritativ, klient faqat ko'rsatadi. */
export type XoMark = 'X' | 'O';
export type XoCell = XoMark | null;
export interface XoState {
  board: XoCell[]; // 9 katak
  turn: XoMark;
  winner: XoMark | 'draw' | null;
  line: number[] | null;
}

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const xoInitial = (): XoState => ({ board: Array(9).fill(null), turn: 'X', winner: null, line: null });

export function xoMove(state: XoState, cell: number, mark: XoMark): XoState {
  if (state.winner) throw new Error("O'yin tugagan");
  if (mark !== state.turn) throw new Error('Sizning navbatingiz emas');
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) throw new Error("Noto'g'ri katak");
  if (state.board[cell]) throw new Error('Katak band');
  const board = state.board.slice();
  board[cell] = mark;
  for (const l of LINES) {
    const [a, b, c] = l as [number, number, number];
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { board, turn: state.turn, winner: board[a] as XoMark, line: l };
    }
  }
  if (board.every(Boolean)) return { board, turn: state.turn, winner: 'draw', line: null };
  return { board, turn: mark === 'X' ? 'O' : 'X', winner: null, line: null };
}

/** Demo rejim uchun oddiy bot: yutish → to'sish → markaz → tasodifiy. */
export function xoBotMove(state: XoState, me: XoMark): number {
  const opp: XoMark = me === 'X' ? 'O' : 'X';
  const free = state.board.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
  const wins = (m: XoMark) =>
    free.find((i) => {
      const b = state.board.slice();
      b[i] = m;
      return LINES.some(([a, c, d]) => b[a!] === m && b[c!] === m && b[d!] === m);
    });
  return wins(me) ?? wins(opp) ?? (free.includes(4) ? 4 : free[Math.floor(Math.random() * free.length)]!);
}
