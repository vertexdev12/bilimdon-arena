/** Matematika o'yini: 20 bosqich, har biri oldingisidan qiyinroq */
import { randInt, shuffle, toChoice, type Rnd } from './random';

export interface MathQuestion { level: number; text: string; answer: number; options: string[]; correct: number }

type Gen = (r: Rnd) => [text: string, answer: number];

/** Bosqichlar: indeks 0 = 1-misol ... 19 = 20-misol */
const LEVELS: Gen[] = [
  (r) => { const a = randInt(2, 9, r), b = randInt(2, 9, r); return [`${a} + ${b}`, a + b]; },
  (r) => { const a = randInt(10, 20, r), b = randInt(2, 9, r); return [`${a} − ${b}`, a - b]; },
  (r) => { const a = randInt(11, 39, r), b = randInt(11, 39, r); return [`${a} + ${b}`, a + b]; },
  (r) => { const a = randInt(40, 99, r), b = randInt(11, 39, r); return [`${a} − ${b}`, a - b]; },
  (r) => { const a = randInt(2, 9, r), b = randInt(2, 9, r); return [`${a} × ${b}`, a * b]; },
  (r) => { const a = randInt(45, 99, r), b = randInt(45, 99, r); return [`${a} + ${b}`, a + b]; },
  (r) => { const b = randInt(3, 9, r), q = randInt(3, 12, r); return [`${b * q} ÷ ${b}`, q]; },
  (r) => { const a = randInt(6, 12, r), b = randInt(6, 12, r); return [`${a} × ${b}`, a * b]; },
  (r) => { const a = randInt(120, 499, r), b = randInt(101, 399, r); return [`${a} + ${b}`, a + b]; },
  (r) => { const a = randInt(2, 9, r), b = randInt(2, 9, r), c = randInt(5, 30, r); return [`${a} × ${b} + ${c}`, a * b + c]; },
  (r) => { const a = randInt(300, 900, r), b = randInt(101, 299, r); return [`${a} − ${b}`, a - b]; },
  (r) => { const a = randInt(12, 49, r), b = randInt(3, 9, r); return [`${a} × ${b}`, a * b]; },
  (r) => { const a = randInt(2, 9, r), b = randInt(2, 9, r), c = randInt(2, 9, r); return [`(${a} + ${b}) × ${c}`, (a + b) * c]; },
  (r) => { const b = randInt(4, 15, r), q = randInt(6, 25, r); return [`${b * q} ÷ ${b}`, q]; },
  (r) => { const a = randInt(11, 25, r); return [`${a}²`, a * a]; },
  (r) => { const p = [10, 20, 25, 30, 40, 50, 75][randInt(0, 6, r)]!, base = randInt(2, 20, r) * 20; return [`${base} ning ${p}%`, (base * p) / 100]; },
  (r) => { const a = randInt(6, 15, r), b = randInt(6, 15, r), c = randInt(10, 60, r); return [`${a} × ${b} − ${c}`, a * b - c]; },
  (r) => { const a = randInt(13, 39, r), b = randInt(13, 29, r); return [`${a} × ${b}`, a * b]; },
  (r) => { const a = randInt(5, 12, r), b = randInt(5, 12, r), c = randInt(3, 9, r), d = randInt(3, 9, r); return [`${a} × ${b} + ${c} × ${d}`, a * b + c * d]; },
  (r) => { const x = randInt(3, 19, r), a = randInt(3, 9, r), b = randInt(5, 40, r); return [`${a}x + ${b} = ${a * x + b}.  x = ?`, x]; },
];
export const MATH_LEVELS = LEVELS.length;

/** Ko'p uchraydigan xatolarga o'xshash chalg'ituvchilar: ±1, ±2, ±10, raqamlar almashuvi */
export function mathDistractors(answer: number, rnd: Rnd = Math.random): number[] {
  const swapped = Math.abs(answer) >= 10 ? Number(String(Math.abs(answer)).split('').reverse().join('')) * Math.sign(answer) : answer + 3;
  const candidates = shuffle([answer + 1, answer - 1, answer + 2, answer - 2, answer + 10, answer - 10, swapped], rnd);
  const out: number[] = [];
  for (const c of candidates) if (c !== answer && c >= 0 && !out.includes(c) && out.length < 3) out.push(c);
  for (let d = 3; out.length < 3; d++) if (!out.includes(answer + d)) out.push(answer + d);
  return out;
}

export function mathQuestion(level: number, rnd: Rnd = Math.random): MathQuestion {
  const gen = LEVELS[Math.min(Math.max(level, 1), LEVELS.length) - 1]!;
  const [expr, answer] = gen(rnd);
  const text = expr.includes('=') ? expr : `${expr} = ?`;
  const { options, correct } = toChoice(String(answer), mathDistractors(answer, rnd).map(String), rnd);
  return { level, text, answer, options, correct };
}

/** 1-dan n-gacha bosqich — har misol oldingisidan qiyinroq */
export const mathQuestions = (n = MATH_LEVELS, rnd: Rnd = Math.random) =>
  Array.from({ length: n }, (_, i) => mathQuestion(Math.round(((i + 1) * MATH_LEVELS) / n), rnd));
