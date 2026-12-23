/**
 * Shashka (rus qoidalari), 8×8. Server ham, Mini App ham shu moduldan foydalanadi.
 *  - oq (0-o'rindiq) pastda, birinchi yuradi; donalar faqat qora kataklarda
 *  - oddiy dona oldinga yuradi, orqaga ham ura oladi; urish MAJBURIY, ketma-ket urish oxirigacha
 *  - oxirgi qatorga yetgan dona damkaga aylanadi (urish paytida ham — davomini damka sifatida uradi)
 *  - damka diagonal bo'ylab istalgan masofaga yuradi va uzoqdan uradi
 *  - urilgan donalar yurish tugaguncha taxtada qoladi va ulardan ikki marta sakrab bo'lmaydi ("turk zarbasi")
 *  - yurishi qolmagan tomon yutqazadi; 30 ta yurish davomida urish ham, oddiy dona yurishi ham bo'lmasa — durang
 */
export type DraughtsColor = 'w' | 'b';
/** 64 belgi: '.' bo'sh, w/b oddiy dona, W/B damka. Indeks = qator*8 + ustun, 0-qator — tepada (qora tomon) */
export type DraughtsBoard = string;

export interface DraughtsMove {
  /** bosib o'tilgan kataklar: [boshlanish, ..., tugash] */
  path: number[];
  /** urilgan donalar kataklari */
  captured: number[];
}

export interface DraughtsPosition { board: DraughtsBoard; turn: DraughtsColor; quiet: number }

export const DRAUGHTS_QUIET_LIMIT = 30;

export function draughtsInitial(): DraughtsPosition {
  let b = '';
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) b += (r + c) % 2 === 1 ? (r < 3 ? 'b' : r > 4 ? 'w' : '.') : '.';
  return { board: b, turn: 'w', quiet: 0 };
}

const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);
const colorOf = (p: string): DraughtsColor | null => (p === 'w' || p === 'W' ? 'w' : p === 'b' || p === 'B' ? 'b' : null);
const isKing = (p: string) => p === 'W' || p === 'B';
const lastRow = (col: DraughtsColor) => (col === 'w' ? 0 : 7);
export const squareName = (i: number) => `${'abcdefgh'[i % 8]}${8 - Math.floor(i / 8)}`;

/** Bitta donaning urish ketma-ketliklari (rekursiv) */
function captureSeqs(board: string[], from: number, col: DraughtsColor, king: boolean, captured: number[], path: number[]): DraughtsMove[] {
  const r = Math.floor(from / 8), c = from % 8;
  const out: DraughtsMove[] = [];
  for (const [dr, dc] of DIRS) {
    if (king) {
      let k = 1;
      // raqib donasigacha bo'sh kataklar
      while (at(r + dr * k, c + dc * k) >= 0 && board[at(r + dr * k, c + dc * k)] === '.') k++;
      const over = at(r + dr * k, c + dc * k);
      if (over < 0 || colorOf(board[over]!) !== (col === 'w' ? 'b' : 'w') || captured.includes(over)) continue;
      const landings: number[] = [];
      for (let j = k + 1; at(r + dr * j, c + dc * j) >= 0 && board[at(r + dr * j, c + dc * j)] === '.'; j++) landings.push(at(r + dr * j, c + dc * j));
      const cont: DraughtsMove[][] = landings.map((l) => captureSeqs(board, l, col, true, [...captured, over], [...path, l]));
      // davom ettirish mumkin bo'lgan qo'nish joylari bo'lsa — faqat ular
      const anyCont = cont.some((x) => x.length > 0);
      landings.forEach((l, i) => {
        if (anyCont) out.push(...cont[i]!);
        else out.push({ path: [...path, l], captured: [...captured, over] });
      });
    } else {
      const over = at(r + dr, c + dc), land = at(r + 2 * dr, c + 2 * dc);
      if (over < 0 || land < 0 || board[land] !== '.' || captured.includes(over)) continue;
      if (colorOf(board[over]!) !== (col === 'w' ? 'b' : 'w')) continue;
      const promoted = Math.floor(land / 8) === lastRow(col);
      const more = captureSeqs(board, land, col, promoted, [...captured, over], [...path, land]);
      if (more.length) out.push(...more);
      else out.push({ path: [...path, land], captured: [...captured, over] });
    }
  }
  return out;
}

/** Navbatdagi tomonning barcha qonuniy yurishlari (urish bo'lsa — faqat urishlar) */
export function draughtsMoves(pos: DraughtsPosition): DraughtsMove[] {
  const caps: DraughtsMove[] = [];
  const quiet: DraughtsMove[] = [];
  for (let i = 0; i < 64; i++) {
    const p = pos.board[i]!;
    if (colorOf(p) !== pos.turn) continue;
    const king = isKing(p);
    const b = pos.board.split('');
    b[i] = '.'; // yurayotgan dona o'z joyini bo'shatadi
    caps.push(...captureSeqs(b, i, pos.turn, king, [], [i]));
    if (caps.length) continue;
    const r = Math.floor(i / 8), c = i % 8;
    for (const [dr, dc] of DIRS) {
      if (!king && dr !== (pos.turn === 'w' ? -1 : 1)) continue;
      for (let k = 1; ; k++) {
        const t = at(r + dr * k, c + dc * k);
        if (t < 0 || pos.board[t] !== '.') break;
        quiet.push({ path: [i, t], captured: [] });
        if (!king) break;
      }
    }
  }
  return caps.length ? caps : quiet;
}

const samePath = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Yurishni qo'llash (noto'g'ri bo'lsa Error) */
export function draughtsApply(pos: DraughtsPosition, path: number[]): { pos: DraughtsPosition; move: DraughtsMove } {
  const move = draughtsMoves(pos).find((m) => samePath(m.path, path));
  if (!move) throw new Error('Qoidaga zid yurish');
  const b = pos.board.split('');
  const from = path[0]!, to = path[path.length - 1]!;
  let piece = b[from]!;
  b[from] = '.';
  for (const x of move.captured) b[x] = '.';
  // yo'lda oxirgi qatorga tekkan bo'lsa (urish davomida) — damka
  if (!isKing(piece) && path.slice(1).some((sq) => Math.floor(sq / 8) === lastRow(pos.turn))) piece = piece.toUpperCase();
  b[to] = piece;
  const manMoved = !isKing(pos.board[from]!);
  return {
    move,
    pos: { board: b.join(''), turn: pos.turn === 'w' ? 'b' : 'w', quiet: move.captured.length || manMoved ? 0 : pos.quiet + 1 },
  };
}

/** O'yin natijasi: g'olib rangi, 'draw' yoki null (davom etmoqda) */
export function draughtsResult(pos: DraughtsPosition): DraughtsColor | 'draw' | null {
  if (!draughtsMoves(pos).length) return pos.turn === 'w' ? 'b' : 'w';
  if (pos.quiet >= DRAUGHTS_QUIET_LIMIT) return 'draw';
  return null;
}

export interface DraughtsPublicState extends DraughtsPosition {
  clocksMs: [number, number];
  lastMove?: DraughtsMove;
}
