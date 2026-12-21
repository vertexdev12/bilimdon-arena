import { and, eq, sql } from 'drizzle-orm';
import { eloUpdate, getGame, pointsToCoins, dailyKey, type GameEndReason } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { addPoints } from './leaderboard';
import { changeCoins } from './coins';
import { onGameFinishedForReferral } from './referral';
import { getSetting } from './settings';
import { touchDailyStreak } from './users';

/** Bot orqali guruhga xabar yuborish — bot ishga tushganda ulanadi (sikl importlarsiz). */
type Notifier = (chatId: number, text: string, replyTo?: number | null) => Promise<void>;
let notifier: Notifier = async () => {};
export const setChatNotifier = (fn: Notifier) => { notifier = fn; };
export const notifyChat: Notifier = (...a) => notifier(...a);

/** Bir o'yinchi uchun mukofot: reyting ballari + kunlik limitli tangalar + streak + referal progress. */
export async function rewardPlayer(p: {
  userId: number; points: number; gameSlug: string; groupId?: number | null;
  reason: GameEndReason; durationSec: number; refId: string;
}) {
  await addPoints({ userId: p.userId, points: p.points, gameSlug: p.gameSlug, groupId: p.groupId });
  const day = dailyKey();
  const { dailyCoinCap } = await getSetting('economy');
  const [dp] = await db.insert(schema.dailyProgress).values({ userId: p.userId, day, gamesPlayed: 1 })
    .onConflictDoUpdate({ target: [schema.dailyProgress.userId, schema.dailyProgress.day], set: { gamesPlayed: sql`${schema.dailyProgress.gamesPlayed} + 1` } })
    .returning();
  const coins = pointsToCoins(p.points, dp?.coinsEarned ?? 0, dailyCoinCap);
  if (coins > 0) {
    await changeCoins({ userId: p.userId, amount: coins, reason: 'game_reward', refType: 'session', refId: p.refId, idempotencyKey: `game:${p.refId}:${p.userId}` });
    await db.update(schema.dailyProgress).set({ coinsEarned: sql`${schema.dailyProgress.coinsEarned} + ${coins}` })
      .where(and(eq(schema.dailyProgress.userId, p.userId), eq(schema.dailyProgress.day, day)));
  }
  await db.update(schema.users).set({ xp: sql`${schema.users.xp} + ${p.points}`, level: sql`1 + floor(sqrt((${schema.users.xp} + ${p.points}) / 100.0))::int` })
    .where(eq(schema.users.id, p.userId));
  await touchDailyStreak(p.userId);
  await onGameFinishedForReferral(p.userId, p.reason, p.durationSec);
  return coins;
}

const POINTS = { win: 30, draw: 12, loss: 5 } as const;

/** Mini App real-time o'yini tugaganda (shaxmat, xo ...). Natija faqat serverda hisoblanadi. */
export async function finishRealtimeSession(opts: {
  sessionId: string; gameSlug: string; chatId: number | null; chatMessageId: number | null;
  players: { userId: number; seat: number; name: string }[];
  winnerSeat: number | null; reason: GameEndReason; startedAt: number; finalState: unknown;
}) {
  const winner = opts.players.find((p) => p.seat === opts.winnerSeat) ?? null;
  const [updated] = await db.update(schema.gameSessions).set({
    status: 'finished', endReason: opts.reason, winnerUserId: winner?.userId ?? null, finishedAt: new Date(), state: opts.finalState,
  }).where(and(eq(schema.gameSessions.id, opts.sessionId), eq(schema.gameSessions.status, 'active'))).returning();
  if (!updated) return; // allaqachon yakunlangan (ikki marta hisoblanmaydi)

  const durationSec = Math.round((Date.now() - opts.startedAt) / 1000);
  for (const p of opts.players) {
    const result = opts.winnerSeat == null ? 'draw' : p.seat === opts.winnerSeat ? 'win' : 'loss';
    await db.update(schema.sessionPlayers).set({ result, score: POINTS[result] })
      .where(and(eq(schema.sessionPlayers.sessionId, opts.sessionId), eq(schema.sessionPlayers.userId, p.userId)));
    await rewardPlayer({ userId: p.userId, points: POINTS[result], gameSlug: opts.gameSlug, groupId: opts.chatId, reason: opts.reason, durationSec, refId: opts.sessionId });
  }

  // Elo
  if (opts.players.length === 2 && (opts.gameSlug === 'shaxmat' || opts.gameSlug === 'xo')) {
    const [a, b] = [...opts.players].sort((x, y) => x.seat - y.seat);
    const ua = await db.query.users.findFirst({ where: eq(schema.users.id, a!.userId) });
    const ub = await db.query.users.findFirst({ where: eq(schema.users.id, b!.userId) });
    if (ua && ub) {
      const ra = opts.gameSlug === 'shaxmat' ? ua.ratingChess : ua.ratingXo;
      const rb = opts.gameSlug === 'shaxmat' ? ub.ratingChess : ub.ratingXo;
      const score = opts.winnerSeat == null ? 0.5 : opts.winnerSeat === a!.seat ? 1 : 0;
      const [na, nb] = eloUpdate(ra, rb, score);
      const key = opts.gameSlug === 'shaxmat' ? 'ratingChess' : 'ratingXo';
      await db.update(schema.users).set({ [key]: na }).where(eq(schema.users.id, a!.userId));
      await db.update(schema.users).set({ [key]: nb }).where(eq(schema.users.id, b!.userId));
    }
  }

  if (opts.gameSlug === 'shaxmat') {
    const s = opts.finalState as { fen: string; pgn: string; clocksMs: [number, number] };
    const result = opts.winnerSeat == null ? '1/2-1/2' : opts.winnerSeat === 0 ? '1-0' : '0-1';
    await db.update(schema.chessGames).set({
      fen: s.fen, pgn: s.pgn, whiteMs: s.clocksMs[0], blackMs: s.clocksMs[1], result,
      whiteId: opts.players.find((p) => p.seat === 0)?.userId, blackId: opts.players.find((p) => p.seat === 1)?.userId,
    }).where(eq(schema.chessGames.sessionId, opts.sessionId));
  }

  // Natijani guruh chatiga chiqarish
  if (opts.chatId) {
    const g = getGame(opts.gameSlug);
    const reasonText: Record<string, string> = { normal: '', resign: ' (taslim bo\'ldi)', timeout: ' (vaqt tugadi)', draw_agreed: ' (kelishilgan durang)', abandoned: ' (o\'yin tashlab ketildi)' };
    const names = opts.players.sort((x, y) => x.seat - y.seat).map((p) => p.name).join(' vs ');
    const text = winner
      ? `🏆 ${g?.emoji ?? ''} <b>${g?.title}</b>: ${esc(names)}\nG'olib: <b>${esc(winner.name)}</b>${reasonText[opts.reason] ?? ''}  +${POINTS.win} ball`
      : `🤝 ${g?.emoji ?? ''} <b>${g?.title}</b>: ${esc(names)} — durang${reasonText[opts.reason] ?? ''}`;
    await notifyChat(opts.chatId, text, opts.chatMessageId).catch(() => {});
  }
}

export const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
