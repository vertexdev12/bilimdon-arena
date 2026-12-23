import { and, eq } from 'drizzle-orm';
import { CONSUMABLES, DAILY_MAX_HINTS, DAILY_WORDS, dailyKey, dailyWordIndex, isValidGuessShape, scoreGuess, splitUzLetters, WORDLE_MAX_TRIES, normalizeUz } from '@bilimdon/shared';
import { consumeItem, itemCount, ShopError } from './shop';
import { db, schema } from '../db/client';
import { rewardPlayer } from './gameResults';

/** Kunlik so'z (Wordle). Javob HECH QACHON klientga yuborilmaydi — faqat baholar. */
export async function getDaily(userId: number) {
  const day = dailyKey();
  const row = await db.query.dailyProgress.findFirst({ where: and(eq(schema.dailyProgress.userId, userId), eq(schema.dailyProgress.day, day)) });
  const answer = DAILY_WORDS[dailyWordIndex()]!;
  const guesses = row?.wordGuesses ?? [];
  const done = !!row?.wordSolved || guesses.length >= WORDLE_MAX_TRIES;
  const letters = splitUzLetters(answer);
  const hintPos = row?.wordHints ?? [];
  return {
    day, maxTries: WORDLE_MAX_TRIES, solved: !!row?.wordSolved,
    hints: hintPos.map((pos) => ({ pos, letter: letters[pos]! })),
    hintsLeft: done ? 0 : DAILY_MAX_HINTS - hintPos.length,
    hintItems: await itemCount(userId, CONSUMABLES.dailyHint),
    rows: guesses.map((g) => ({ guess: g, marks: scoreGuess(answer, g) })),
    answer: done ? answer : null,
  };
}

export async function guessDaily(userId: number, rawGuess: string) {
  const guess = normalizeUz(rawGuess);
  if (!isValidGuessShape(guess)) throw Object.assign(new Error('5 ta harfli so\'z kiriting'), { statusCode: 400 });
  const cur = await getDaily(userId);
  if (cur.solved || cur.rows.length >= cur.maxTries) throw Object.assign(new Error('Bugungi urinishlar tugagan'), { statusCode: 400 });
  const day = cur.day;
  const answer = DAILY_WORDS[dailyWordIndex()]!;
  const solved = normalizeUz(answer) === guess;
  const guesses = [...cur.rows.map((r) => r.guess), guess];
  await db.insert(schema.dailyProgress).values({ userId, day, wordGuesses: guesses, wordSolved: solved })
    .onConflictDoUpdate({ target: [schema.dailyProgress.userId, schema.dailyProgress.day], set: { wordGuesses: guesses, wordSolved: solved } });
  if (solved) {
    // har bir ochilgan harf uchun 10 ball kam (eng kamida 10)
    const points = Math.max(10, 20 + (cur.maxTries - guesses.length) * 10 - cur.hints.length * 10);
    await rewardPlayer({ userId, points, gameSlug: 'soz', reason: 'normal', durationSec: 60, refId: `daily:${day}` });
  }
  return getDaily(userId);
}

/** Do'kondagi «harf ochish»: hali topilmagan bitta harfni ochadi va buyumdan bittasini sarflaydi */
export async function useDailyHint(userId: number) {
  const cur = await getDaily(userId);
  if (cur.solved || cur.rows.length >= cur.maxTries) throw new ShopError("Bugungi o'yin tugagan");
  if (cur.hints.length >= DAILY_MAX_HINTS) throw new ShopError(`Kuniga ko'pi bilan ${DAILY_MAX_HINTS} ta harf ochiladi`);
  const answer = DAILY_WORDS[dailyWordIndex()]!;
  const known = new Set(cur.hints.map((h) => h.pos));
  for (const r of cur.rows) r.marks.forEach((m, i) => { if (m === 'correct') known.add(i); });
  const pos = splitUzLetters(answer).findIndex((_, i) => !known.has(i));
  if (pos < 0) throw new ShopError('Barcha harflar allaqachon ochiq');
  if (!(await consumeItem(userId, CONSUMABLES.dailyHint))) throw new ShopError("«Harf ochish» qolmagan — do'kondan oling");
  const day = cur.day;
  await db.insert(schema.dailyProgress).values({ userId, day, wordHints: [pos] })
    .onConflictDoUpdate({ target: [schema.dailyProgress.userId, schema.dailyProgress.day], set: { wordHints: [...cur.hints.map((h) => h.pos), pos] } });
  return getDaily(userId);
}
