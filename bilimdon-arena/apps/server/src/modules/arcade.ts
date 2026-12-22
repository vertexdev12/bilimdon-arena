/**
 * Arkada o'yinlari (hozircha Bolta): server "seed" beradi, mijoz o'ynaydi va bosishlarni yuboradi,
 * server ularni qayta o'ynab ochkoni o'zi hisoblaydi. Har seed bir marta ishlatiladi.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { boltaReplay, type BoltaTap } from '@bilimdon/shared';
import { rewardPlayer } from './gameResults';
import { submitBest } from './leaderboard';
import { recordArcadeScore } from './tournaments';

interface Run { userId: number; seed: number; startedAt: number }
const RUN_TTL_MS = 30 * 60_000;
const MAX_ACTIVE_PER_USER = 3;
const runs = new Map<string, Run>();

function sweep(now = Date.now()) {
  for (const [id, r] of runs) if (now - r.startedAt > RUN_TTL_MS) runs.delete(id);
}

export class ArcadeError extends Error {}

export function startBoltaRun(userId: number, now = Date.now()) {
  sweep(now);
  const mine = [...runs.entries()].filter(([, r]) => r.userId === userId).sort((a, b) => a[1].startedAt - b[1].startedAt);
  while (mine.length >= MAX_ACTIVE_PER_USER) runs.delete(mine.shift()![0]);
  const runId = randomBytes(9).toString('base64url');
  const seed = randomInt(1, 2 ** 31 - 1);
  runs.set(runId, { userId, seed, startedAt: now });
  return { runId, seed };
}

/** Ochko → reyting ballari (o'yinga ko'ra cheklangan, tangalar kunlik limitga bo'ysunadi) */
export const boltaPoints = (score: number) => Math.min(50, Math.floor(score / 4));

export async function finishBoltaRun(userId: number, runId: string, taps: BoltaTap[], now = Date.now()) {
  const run = runs.get(runId);
  if (!run || run.userId !== userId) throw new ArcadeError("O'yin topilmadi yoki muddati o'tgan");
  runs.delete(runId); // bir martalik
  const res = boltaReplay(run.seed, taps);
  if (!res.ok) throw new ArcadeError(res.error ?? "Natija tekshiruvdan o'tmadi");
  const lastTap = taps.length ? taps[taps.length - 1]![0] : 0;
  if (lastTap > now - run.startedAt + 2_000) throw new ArcadeError("Natija tekshiruvdan o'tmadi");

  const { best, isRecord } = await submitBest(userId, 'bolta', res.score);
  await recordArcadeScore('bolta', userId, res.score); // qatnashayotgan Bolta turnirlari
  const points = boltaPoints(res.score);
  const coins = points > 0
    ? await rewardPlayer({ userId, points, gameSlug: 'bolta', reason: res.chops >= 10 ? 'normal' : 'abandoned', durationSec: Math.round(res.durationMs / 1000), refId: `bolta:${runId}` })
    : 0;
  return { score: res.score, chops: res.chops, death: res.death, best, isRecord, points, coins };
}
