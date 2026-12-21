import { splitUzLetters, normalizeUz } from '../text';

export type LetterMark = 'correct' | 'present' | 'absent';
export const WORDLE_LENGTH = 5;
export const WORDLE_MAX_TRIES = 6;

/** 5 harfli (o', g', sh, ch, ng — bitta harf) o'zbekcha so'zlar. */
export const DAILY_WORDS = [
  'kitob', 'qalam', 'bahor', 'dunyo', 'daryo', 'osmon', 'shamol', "o'rmon", 'kumush', 'chiroq',
  'bilim', 'zamin', 'ilhom', 'vatan', 'sabzi', 'qovun', 'bulut', 'sahro', 'baliq', 'quyon',
  'jahon', 'inson', 'hayot', 'sevgi', 'tilak', "g'olib", 'shahar', 'olmos', 'lochin', 'tulki',
];

/** Kun indeksi (UTC+5, Toshkent) — hamma uchun bir xil so'z. */
export function dailyWordIndex(date = new Date(), total = DAILY_WORDS.length): number {
  const tashkent = new Date(date.getTime() + 5 * 3600_000);
  const day = Math.floor(Date.UTC(tashkent.getUTCFullYear(), tashkent.getUTCMonth(), tashkent.getUTCDate()) / 86400_000);
  // oddiy aralashtirish: ketma-ket kunlar ketma-ket so'z bermasin
  return (day * 7919) % total;
}

export const dailyKey = (date = new Date()) => new Date(date.getTime() + 5 * 3600_000).toISOString().slice(0, 10);

export function isValidGuessShape(guess: string): boolean {
  const letters = splitUzLetters(guess);
  return letters.length === WORDLE_LENGTH && letters.every((l) => /^[a-z']+$/.test(l));
}

/** Wordle baholash (takrorlanuvchi harflar to'g'ri hisoblanadi). */
export function scoreGuess(answer: string, guess: string): LetterMark[] {
  const a = splitUzLetters(answer);
  const g = splitUzLetters(normalizeUz(guess));
  const marks: LetterMark[] = Array(g.length).fill('absent');
  const remaining = new Map<string, number>();
  g.forEach((l, i) => {
    if (a[i] === l) marks[i] = 'correct';
    else remaining.set(a[i]!, (remaining.get(a[i]!) ?? 0) + 1);
  });
  g.forEach((l, i) => {
    if (marks[i] === 'correct') return;
    const n = remaining.get(l) ?? 0;
    if (n > 0) {
      marks[i] = 'present';
      remaining.set(l, n - 1);
    }
  });
  return marks;
}
