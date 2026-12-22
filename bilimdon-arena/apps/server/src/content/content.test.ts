import { describe, expect, it } from 'vitest';
import { COUNTRIES, SIMILAR_FLAGS, countryByCode } from './countries';
import { QUIZ_BANK, pickQuizQuestions, parseQuizArg } from './quiz';
import { flagQuestions, flagDistractors } from './flags';
import { mathQuestions, MATH_LEVELS } from './math';
import { WORDS, wordPuzzles } from './words';
import { PROVERBS, proverbQuestions } from './proverbs';
import { EMOJI_RIDDLES, emojiQuestions } from './emoji';

const validChoice = (q: { options: string[]; correct: number }) => {
  expect(q.options).toHaveLength(4);
  expect(new Set(q.options).size).toBe(4);
  expect(q.correct).toBeGreaterThanOrEqual(0);
  expect(q.correct).toBeLessThan(4);
};

describe('kontent', () => {
  it("195 ta davlat, kodlar va nomlar takrorlanmaydi, o'xshash bayroqlar mavjud kodlardan", () => {
    expect(COUNTRIES).toHaveLength(195);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(195);
    expect(new Set(COUNTRIES.map((c) => c.name)).size).toBe(195);
    for (const code of SIMILAR_FLAGS.flat()) expect(countryByCode.has(code), code).toBe(true);
  });

  it("viktorinada kamida 1000 ta to'g'ri tuzilgan, takrorlanmas savol bor", () => {
    expect(QUIZ_BANK.length).toBeGreaterThanOrEqual(1000);
    expect(new Set(QUIZ_BANK.map((q) => q.text)).size).toBe(QUIZ_BANK.length);
    expect(new Set(QUIZ_BANK.map((q) => q.id)).size).toBe(QUIZ_BANK.length);
    for (const q of QUIZ_BANK) {
      const opts = [q.answer, ...q.wrong];
      expect(new Set(opts).size, q.text).toBe(4);
      expect([1, 2, 3]).toContain(q.difficulty);
    }
    for (const d of [1, 2, 3]) expect(QUIZ_BANK.filter((q) => q.difficulty === d).length).toBeGreaterThan(200);
  });

  it('viktorina tanlovi: 10 ta, takrorsiz, osondan qiyinga, exclude hisobga olinadi', () => {
    const qs = pickQuizQuestions(10);
    expect(qs).toHaveLength(10);
    expect(new Set(qs.map((q) => q.id)).size).toBe(10);
    expect(qs.map((q) => q.difficulty)).toEqual([...qs.map((q) => q.difficulty)].sort());
    const ex = new Set(qs.map((q) => q.id));
    expect(pickQuizQuestions(10, { exclude: ex }).some((q) => ex.has(q.id))).toBe(false);
    expect(pickQuizQuestions(5, { difficulty: 3 }).every((q) => q.difficulty === 3)).toBe(true);
    expect(parseQuizArg('qiyin')).toEqual({ difficulty: 3 });
    expect(parseQuizArg("o'rtacha")).toEqual({ difficulty: 2 });
    expect(parseQuizArg('tarix')).toEqual({ category: 'tarix' });
  });

  it("bayroq savollari: 4 variant, chalg'ituvchilar o'xshash bayroqlardan", () => {
    for (const q of flagQuestions(30)) {
      validChoice(q);
      expect(q.options[q.correct]).toBe(q.country.name);
      expect(q.imageUrl).toMatch(/^https:\/\/flagcdn\.com\/w640\/[a-z]{2}\.png$/);
    }
    const id = countryByCode.get('ID')!;
    const d = flagDistractors(id).map((c) => c.code);
    expect(d.filter((c) => ['MC', 'PL', 'SG'].includes(c)).length).toBe(3);
  });

  it('matematika: 20 ta misol, javob variantlar ichida', () => {
    const qs = mathQuestions();
    expect(qs).toHaveLength(MATH_LEVELS);
    expect(MATH_LEVELS).toBe(20);
    qs.forEach((q, i) => { validChoice(q); expect(q.options[q.correct]).toBe(String(q.answer)); expect(q.level).toBe(i + 1); });
  });

  it("so'z, maqol va emoji namunalari", () => {
    expect(WORDS.length).toBeGreaterThan(250);
    const w = wordPuzzles(10);
    expect(w).toHaveLength(10);
    for (const p of w) expect([...p.scrambled].sort()).toEqual([...p.letters].sort());
    expect(PROVERBS.length).toBeGreaterThanOrEqual(50);
    proverbQuestions(10).forEach(validChoice);
    expect(EMOJI_RIDDLES.length).toBeGreaterThanOrEqual(40);
    emojiQuestions(10).forEach(validChoice);
  });
});
