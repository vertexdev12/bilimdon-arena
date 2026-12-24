import { randomBytes } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getGame } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { REALTIME_GAMES } from '../realtime/games';

/** Kod amal qilish muddati: shu vaqtdan eski kutilayotgan o'yinga kod bilan kirib bo'lmaydi */
export const JOIN_CODE_TTL_MS = 30 * 60_000;

/** Kutilayotgan o'yinlar orasida takrorlanmaydigan 6 xonali kod */
async function newJoinCode(): Promise<string> {
  const since = new Date(Date.now() - JOIN_CODE_TTL_MS);
  for (let i = 0; i < 10; i++) {
    const code = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
    const busy = await db.select({ id: schema.gameSessions.id }).from(schema.gameSessions)
      .where(and(eq(schema.gameSessions.joinCode, code), eq(schema.gameSessions.status, 'waiting'), sql`${schema.gameSessions.createdAt} > ${since}`)).limit(1);
    if (!busy.length) return code;
  }
  throw new Error("Kod yaratib bo'lmadi, qayta urinib ko'ring");
}

/** Kod bo'yicha kutilayotgan o'yinni topish (kod bilan qo'shilish) */
export async function findByJoinCode(raw: string) {
  const code = raw.replace(/\D/g, '');
  if (code.length !== 6) return null;
  const since = new Date(Date.now() - JOIN_CODE_TTL_MS);
  const [s] = await db.select({ id: schema.gameSessions.id, gameSlug: schema.gameSessions.gameSlug, createdBy: schema.gameSessions.createdBy })
    .from(schema.gameSessions)
    .where(and(eq(schema.gameSessions.joinCode, code), eq(schema.gameSessions.status, 'waiting'), sql`${schema.gameSessions.createdAt} > ${since}`))
    .orderBy(desc(schema.gameSessions.createdAt)).limit(1);
  return s ?? null;
}

/** start_param uchun qisqa, taxmin qilib bo'lmaydigan id (10 belgi, base64url). */
export const newSessionId = () => randomBytes(8).toString('base64url').slice(0, 10);

export async function createSession(opts: { gameSlug: string; creatorId: number; chatId?: number | null; tournamentId?: number }) {
  const def = getGame(opts.gameSlug);
  const rt = REALTIME_GAMES[opts.gameSlug];
  if (!def || !rt) throw new Error('Bu o\'yin hozircha Mini App sessiyasini qo\'llamaydi');
  // Spamga qarshi: bir kishida ko'pi bilan 3 ta kutilayotgan duel — eskisi bekor qilinadi
  const waiting = await db.select({ id: schema.gameSessions.id }).from(schema.gameSessions)
    .where(and(eq(schema.gameSessions.createdBy, opts.creatorId), eq(schema.gameSessions.status, 'waiting')))
    .orderBy(desc(schema.gameSessions.createdAt));
  if (waiting.length >= 3) {
    await db.update(schema.gameSessions).set({ status: 'cancelled' })
      .where(and(inArray(schema.gameSessions.id, waiting.slice(2).map((w) => w.id)), eq(schema.gameSessions.status, 'waiting')));
  }
  const id = newSessionId();
  const state = rt.init(Date.now());
  await db.insert(schema.gameSessions).values({
    id, gameSlug: opts.gameSlug, chatId: opts.chatId ?? null, createdBy: opts.creatorId,
    tournamentId: opts.tournamentId, status: 'waiting', state, joinCode: await newJoinCode(),
  });
  // Yaratuvchi darhol 1-o'rinni egallaydi: havolani bosgan birinchi odam — raqib, qolganlar kuzatuvchi
  await db.insert(schema.sessionPlayers).values({ sessionId: id, userId: opts.creatorId, seat: 0 }).onConflictDoNothing();
  if (opts.gameSlug === 'shaxmat') {
    const s = state as { fen: string; clocksMs: [number, number] };
    await db.insert(schema.chessGames).values({ sessionId: id, fen: s.fen, whiteMs: s.clocksMs[0], blackMs: s.clocksMs[1] });
  }
  return id;
}

export const setSessionMessage = (id: string, messageId: number) =>
  db.update(schema.gameSessions).set({ chatMessageId: messageId }).where(eq(schema.gameSessions.id, id));

export const getSession = (id: string) => db.query.gameSessions.findFirst({ where: eq(schema.gameSessions.id, id) });

export const getSessionPlayers = (id: string) =>
  db.select({ userId: schema.sessionPlayers.userId, seat: schema.sessionPlayers.seat, name: schema.users.firstName })
    .from(schema.sessionPlayers).innerJoin(schema.users, eq(schema.users.id, schema.sessionPlayers.userId))
    .where(eq(schema.sessionPlayers.sessionId, id));

/** Jonli o'yinlar (spectator) ro'yxati */
export async function liveSessions(limit = 20) {
  const rows = await db.select().from(schema.gameSessions)
    .where(inArray(schema.gameSessions.status, ['waiting', 'active']))
    .orderBy(desc(schema.gameSessions.createdAt)).limit(limit);
  return rows.map((r) => ({ id: r.id, gameSlug: r.gameSlug, status: r.status, chatId: r.chatId, createdAt: r.createdAt }));
}

/**
 * Guruhdagi hali tugamagan duel (raqib kutilmoqda — 15 daqiqagacha, o'ynalmoqda — 2 soatgacha).
 * Tashlab ketilgan sessiya guruhni abadiy band qilib qo'ymasligi uchun vaqt chegarasi bor.
 */
export async function openSessionForChat(chatId: number) {
  const [row] = await db.select({ id: schema.gameSessions.id, gameSlug: schema.gameSessions.gameSlug, status: schema.gameSessions.status })
    .from(schema.gameSessions)
    .where(and(eq(schema.gameSessions.chatId, chatId), sql`(
      (${schema.gameSessions.status} = 'waiting' and ${schema.gameSessions.createdAt} > now() - interval '15 minutes') or
      (${schema.gameSessions.status} = 'active' and coalesce(${schema.gameSessions.startedAt}, ${schema.gameSessions.createdAt}) > now() - interval '2 hours'))`))
    .limit(1);
  return row ?? null;
}

/** /stop: guruhda raqib kutayotgan duellarni bekor qiladi */
export async function cancelWaitingForChat(chatId: number) {
  const rows = await db.update(schema.gameSessions).set({ status: 'cancelled' })
    .where(and(eq(schema.gameSessions.chatId, chatId), eq(schema.gameSessions.status, 'waiting')))
    .returning({ id: schema.gameSessions.id });
  return rows.length;
}

/** Eski "waiting" sessiyalarni bekor qilish (cron/ticker) */
export async function cancelStaleSessions(olderThanMin = 30) {
  await db.update(schema.gameSessions).set({ status: 'cancelled' })
    .where(and(eq(schema.gameSessions.status, 'waiting'), sql`${schema.gameSessions.createdAt} < now() - (${olderThanMin} || ' minutes')::interval`));
}
