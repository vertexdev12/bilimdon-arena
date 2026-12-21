import { and, eq } from 'drizzle-orm';
import { DAILY_WORDS, dailyKey, dailyWordIndex, isValidGuessShape, scoreGuess, WORDLE_MAX_TRIES, normalizeUz } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { rewardPlayer } from './gameResults';

/** Kunlik so'z (Wordle). Javob HECH QACHON klientga yuborilmaydi — faqat baholar. */
export async function getDaily(userId: number) {
  const day = dailyKey();
  const row = await db.query.dailyProgress.findFirst({ where: and(eq(schema.dailyProgress.userId, userId), eq(schema.dailyProgress.day, day)) });
  const answer = DAILY_WORDS[dailyWordIndex()]!;
  const guesses = row?.wordGuesses ?? [];
  const done = !!row?.wordSolved || guesses.length >= WORDLE_MAX_TRIES;
  return {
    day, maxTries: WORDLE_MAX_TRIES, solved: !!row?.wordSolved,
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
    const points = 20 + (cur.maxTries - guesses.length) * 10;
    await rewardPlayer({ userId, points, gameSlug: 'soz', reason: 'normal', durationSec: 60, refId: `daily:${day}` });
  }
  return getDaily(userId);
}
