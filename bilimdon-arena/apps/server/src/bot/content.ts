/** Chat o'yinlari uchun raundlar generatori */
import { splitUzLetters } from '@bilimdon/shared';
import { TARIX, GEOGRAFIYA, FLAGS, MAQOLLAR, SCRAMBLE_WORDS, type McQuestion } from '../data/questions';
import type { Round } from './chatGames';

const shuffle = <T>(a: T[]) => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; }
  return b;
};

const mc = (q: McQuestion): Round => {
  const order = shuffle(q.options.map((_, i) => i));
  return { kind: 'mc', text: q.text, options: order.map((i) => q.options[i]!), correct: order.indexOf(q.correct), explanation: q.explanation };
};

export function mathQuestion(): McQuestion {
  const ops = ['+', '−', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)]!;
  const a = op === '×' ? 2 + Math.floor(Math.random() * 18) : 10 + Math.floor(Math.random() * 90);
  const b = op === '×' ? 2 + Math.floor(Math.random() * 12) : 5 + Math.floor(Math.random() * 60);
  const ans = op === '+' ? a + b : op === '−' ? a - b : a * b;
  const wrong = new Set<number>();
  while (wrong.size < 3) { const d = ans + (Math.floor(Math.random() * 21) - 10); if (d !== ans) wrong.add(d); }
  return { text: `🧮 ${a} ${op} ${b} = ?`, options: [String(ans), ...[...wrong].map(String)], correct: 0 };
}

export type QuizSubject = 'tarix' | 'matematika' | 'geografiya' | 'aralash';

export function quizRounds(subject: QuizSubject, n = 5): Round[] {
  if (subject === 'matematika') return Array.from({ length: n }, () => mc(mathQuestion()));
  const pool = subject === 'tarix' ? TARIX : subject === 'geografiya' ? GEOGRAFIYA : [...TARIX, ...GEOGRAFIYA];
  return shuffle(pool).slice(0, n).map(mc);
}

export function flagRounds(n = 5): Round[] {
  return shuffle(FLAGS).slice(0, n).map(([flag, name]) => {
    const wrong = shuffle(FLAGS.filter(([, x]) => x !== name)).slice(0, 3).map(([, x]) => x);
    return mc({ text: `Bu qaysi davlat bayrog'i?\n\n<b>${flag}</b>`, options: [name, ...wrong], correct: 0 });
  });
}

export function maqolRounds(n = 5): Round[] {
  return shuffle(MAQOLLAR).slice(0, n).map(([start, end]) => {
    const wrong = shuffle(MAQOLLAR.filter(([, e]) => e !== end)).slice(0, 3).map(([, e]) => e);
    return mc({ text: `Maqolni davom ettiring:\n<b>${start} ...</b>`, options: [end, ...wrong], correct: 0 });
  });
}

/** So'z o'yini: harflari aralashtirilgan so'z (o', g', sh, ch — bitta harf sifatida) */
export function scrambleRounds(n = 5): Round[] {
  return shuffle(SCRAMBLE_WORDS).slice(0, n).map((w) => {
    const letters = splitUzLetters(w);
    let mixed = shuffle(letters);
    for (let i = 0; i < 5 && mixed.join('') === letters.join(''); i++) mixed = shuffle(letters);
    return { kind: 'text', text: `🔤 Harflardan so'z tuzing:\n<b>${mixed.map((l) => l.toUpperCase()).join(' · ')}</b>`, answer: w, hint: `${letters.length} ta harf, birinchisi: ${letters[0]!.toUpperCase()}` };
  });
}
