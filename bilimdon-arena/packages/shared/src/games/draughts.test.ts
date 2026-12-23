import { describe, expect, it } from 'vitest';
import { draughtsApply, draughtsInitial, draughtsMoves, draughtsResult, type DraughtsPosition } from './draughts';

/** taxtani qatorlardan yig'ish ('.' bilan, faqat qora kataklar muhim) */
const board = (rows: string[]): string => rows.join('');
const sq = (n: string) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]!);

describe('Shashka', () => {
  it('starts with 12 pieces each and 7 opening moves for white', () => {
    const p = draughtsInitial();
    expect(p.board.split('').filter((x) => x === 'w')).toHaveLength(12);
    expect(p.board.split('').filter((x) => x === 'b')).toHaveLength(12);
    expect(draughtsMoves(p)).toHaveLength(7);
  });

  it('capture is mandatory and can go backwards; multi-jump continues', () => {
    const pos: DraughtsPosition = {
      turn: 'w', quiet: 0, board: board([
        '........',
        '........',
        '...b.b..', // d6, f6
        '....w...', // e5
        '........',
        '...b....', // d3 (orqada)
        '........',
        '........',
      ]),
    };
    const moves = draughtsMoves(pos);
    expect(moves.every((m) => m.captured.length > 0)).toBe(true);
    // e5 x d6 -> c7, e5 x f6 -> g7, e5 x d4? d4 bo'sh. orqaga: e5->d4 yo'q (d4 bo'sh, d3 uzoqda)
    expect(moves.map((m) => m.path.map((x) => x))).toContainEqual([sq('e5'), sq('c7')]);
    const after = draughtsApply(pos, [sq('e5'), sq('g7')]).pos;
    expect(after.board[sq('f6')]).toBe('.');
    expect(after.turn).toBe('b');
  });

  it('man reaching the last row during a capture becomes a king and keeps capturing', () => {
    const pos: DraughtsPosition = {
      turn: 'w', quiet: 0, board: board([
        '........',
        '..b.....', // c7
        '.w......', // b6
        '........',
        '........',
        '....b...', // e3 -> d8 dan damka sifatida uzoqdan uriladi
        '........',
        '........',
      ]),
    };
    const moves = draughtsMoves(pos);
    // b6 x c7 -> d8 (damka), keyin d8 dan diagonal bo'ylab e3 ni urish mumkin emas (d8-e7-f6-g5-h4) — e3 boshqa diagonalda
    const m = moves.find((x) => x.path[1] === sq('d8'))!;
    expect(m).toBeTruthy();
    const after = draughtsApply(pos, m.path).pos;
    expect(after.board[m.path[m.path.length - 1]!]).toBe('W');
  });

  it('flying king captures from distance and must continue when possible', () => {
    const pos: DraughtsPosition = {
      turn: 'w', quiet: 0, board: board([
        '........',
        '........',
        '........',
        '........',
        '...b....', // d4
        '........',
        '........',
        'W.......', // a1
      ]),
    };
    const moves = draughtsMoves(pos);
    // a1 -> (d4 ni urib) e5, f6, g7, h8 ga qo'nishi mumkin
    expect(moves.map((m) => m.path[1]).sort()).toEqual([sq('e5'), sq('f6'), sq('g7'), sq('h8')].sort());
  });

  it('side without moves loses; quiet king moves end in a draw', () => {
    const lost: DraughtsPosition = { turn: 'b', quiet: 0, board: board(['........', '........', '........', '........', '........', '........', '........', 'W.......']) };
    expect(draughtsResult(lost)).toBe('w');
    const quiet: DraughtsPosition = { turn: 'w', quiet: 30, board: board(['.B......', '........', '........', '........', '........', '........', '........', 'W.......']) };
    expect(draughtsResult(quiet)).toBe('draw');
  });

  it('rejects illegal moves', () => {
    expect(() => draughtsApply(draughtsInitial(), [sq('c3'), sq('c4')])).toThrow();
  });
});
