import { and, desc, eq, sql, inArray } from 'drizzle-orm';
import { badgeEmoji } from '@bilimdon/shared';
import { db, schema } from '../db/client';

/** ISO hafta kaliti: 2026-W51 (Toshkent vaqti bilan) */
export function weekKey(d = new Date()): string {
  const t = new Date(d.getTime() + 5 * 3600_000);
  const date = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** game_best — arkada o'yinlaridagi eng yaxshi natija (yig'ilmaydi, faqat rekord yangilanadi) */
type Scope = 'global' | 'weekly' | 'game' | 'game_best' | 'group' | 'group_league';

async function bump(scope: Scope, period: string, subjectId: number, score: number, gameSlug = '', groupId = 0) {
  await db.insert(schema.leaderboards).values({ scope, period, gameSlug, groupId, subjectId, score })
    .onConflictDoUpdate({
      target: [schema.leaderboards.scope, schema.leaderboards.period, schema.leaderboards.gameSlug, schema.leaderboards.groupId, schema.leaderboards.subjectId],
      set: { score: sql`${schema.leaderboards.score} + ${score}`, updatedAt: new Date() },
    });
}

/**
 * O'yin ballarini barcha reytinglarga yozadi:
 *  global (all), haftalik, o'yin bo'yicha, guruh ichidagi haftalik MVP va Guruhlar ligasi.
 */
export async function addPoints(p: { userId: number; points: number; gameSlug: string; groupId?: number | null }) {
  if (p.points <= 0) return;
  const wk = weekKey();
  await bump('global', 'all', p.userId, p.points);
  await bump('weekly', wk, p.userId, p.points);
  await bump('game', 'all', p.userId, p.points, p.gameSlug);
  if (p.groupId) {
    await bump('group', wk, p.userId, p.points, '', p.groupId);
    await bump('group_league', wk, p.groupId, p.points);
    await db.insert(schema.groupMembers).values({ groupId: p.groupId, userId: p.userId, pointsTotal: p.points, gamesPlayed: 1, lastPlayedAt: new Date() })
      .onConflictDoUpdate({
        target: [schema.groupMembers.groupId, schema.groupMembers.userId],
        set: { pointsTotal: sql`${schema.groupMembers.pointsTotal} + ${p.points}`, gamesPlayed: sql`${schema.groupMembers.gamesPlayed} + 1`, lastPlayedAt: new Date() },
      });
  }
}

/** Arkada rekordi: yangi natija eskisidan yaxshi bo'lsa yoziladi. true — yangi rekord. */
export async function submitBest(userId: number, gameSlug: string, score: number): Promise<{ best: number; isRecord: boolean }> {
  const prev = await db.query.leaderboards.findFirst({ where: and(
    eq(schema.leaderboards.scope, 'game_best'), eq(schema.leaderboards.period, 'all'), eq(schema.leaderboards.gameSlug, gameSlug),
    eq(schema.leaderboards.groupId, 0), eq(schema.leaderboards.subjectId, userId),
  ) });
  if (score <= 0) return { best: prev?.score ?? 0, isRecord: false };
  await db.insert(schema.leaderboards).values({ scope: 'game_best', period: 'all', gameSlug, groupId: 0, subjectId: userId, score })
    .onConflictDoUpdate({
      target: [schema.leaderboards.scope, schema.leaderboards.period, schema.leaderboards.gameSlug, schema.leaderboards.groupId, schema.leaderboards.subjectId],
      set: { score: sql`greatest(${schema.leaderboards.score}, ${score})`, updatedAt: new Date() },
    });
  return { best: Math.max(prev?.score ?? 0, score), isRecord: score > (prev?.score ?? 0) };
}

/** Guruhning barcha vaqtdagi reytingi: shu guruhda o'ynalgan o'yinlardan to'plangan ballar */
export async function groupAllTime(groupId: number, limit = 10) {
  const rows = await db.select({ id: schema.groupMembers.userId, score: schema.groupMembers.pointsTotal, games: schema.groupMembers.gamesPlayed, name: schema.users.firstName, badge: schema.users.equippedBadge })
    .from(schema.groupMembers).innerJoin(schema.users, eq(schema.users.id, schema.groupMembers.userId))
    .where(eq(schema.groupMembers.groupId, groupId))
    .orderBy(desc(schema.groupMembers.pointsTotal)).limit(Math.min(limit, 100));
  return rows.map((r, i) => ({ rank: i + 1, ...r, badge: badgeEmoji(r.badge) }));
}

/** Mini App: foydalanuvchi o'ynagan guruhlar, har biridagi top-5 va o'z o'rni (barcha vaqt) */
export async function myGroups(userId: number, limit = 5) {
  const mine = await db.select({ groupId: schema.groupMembers.groupId, points: schema.groupMembers.pointsTotal, title: schema.groups.title })
    .from(schema.groupMembers).innerJoin(schema.groups, eq(schema.groups.id, schema.groupMembers.groupId))
    .where(eq(schema.groupMembers.userId, userId))
    .orderBy(desc(schema.groupMembers.lastPlayedAt)).limit(limit);
  return Promise.all(mine.map(async (g) => {
    const [ahead] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.groupMembers)
      .where(and(eq(schema.groupMembers.groupId, g.groupId), sql`${schema.groupMembers.pointsTotal} > ${g.points}`));
    const rows = await groupAllTime(g.groupId, 5);
    return { id: g.groupId, title: g.title, myRank: (ahead?.n ?? 0) + 1, myPoints: g.points, rows: rows.map(({ rank, id, name, score }) => ({ rank, id, name, score })) };
  }));
}

/** Foydalanuvchining umumiy (barcha vaqt) reytingdagi o'rni */
export async function globalRank(userId: number): Promise<{ rank: number; score: number } | null> {
  const me = await db.query.leaderboards.findFirst({ where: and(
    eq(schema.leaderboards.scope, 'global'), eq(schema.leaderboards.period, 'all'), eq(schema.leaderboards.gameSlug, ''),
    eq(schema.leaderboards.groupId, 0), eq(schema.leaderboards.subjectId, userId),
  ) });
  if (!me) return null;
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.leaderboards).where(and(
    eq(schema.leaderboards.scope, 'global'), eq(schema.leaderboards.period, 'all'), eq(schema.leaderboards.gameSlug, ''),
    eq(schema.leaderboards.groupId, 0), sql`${schema.leaderboards.score} > ${me.score}`,
  ));
  return { rank: (r?.n ?? 0) + 1, score: me.score };
}

export async function top(opts: { scope: Scope; period?: string; gameSlug?: string; groupId?: number; limit?: number }) {
  const period = opts.period ?? (['global', 'game', 'game_best'].includes(opts.scope) ? 'all' : weekKey());
  const rows = await db.select().from(schema.leaderboards).where(and(
    eq(schema.leaderboards.scope, opts.scope),
    eq(schema.leaderboards.period, period),
    eq(schema.leaderboards.gameSlug, opts.gameSlug ?? ''),
    eq(schema.leaderboards.groupId, opts.groupId ?? 0),
    // bloklangan guruhlar ligada ko'rinmaydi
    opts.scope === 'group_league' ? sql`not exists (select 1 from ${schema.groups} where ${schema.groups.id} = ${schema.leaderboards.subjectId} and ${schema.groups.isBlocked})` : undefined,
  )).orderBy(desc(schema.leaderboards.score)).limit(Math.min(opts.limit ?? 50, 100));

  const ids = rows.map((r) => r.subjectId);
  if (!ids.length) return [];
  if (opts.scope === 'group_league') {
    const gs = await db.select({ id: schema.groups.id, title: schema.groups.title }).from(schema.groups).where(inArray(schema.groups.id, ids));
    const m = new Map(gs.map((g) => [g.id, g.title]));
    return rows.map((r, i) => ({ rank: i + 1, id: r.subjectId, name: m.get(r.subjectId) ?? 'Guruh', frame: null, badge: null as string | null, score: r.score }));
  }
  const us = await db.select({ id: schema.users.id, firstName: schema.users.firstName, username: schema.users.username, frame: schema.users.equippedFrame, badge: schema.users.equippedBadge })
    .from(schema.users).where(inArray(schema.users.id, ids));
  const m = new Map(us.map((u) => [u.id, u]));
  return rows.map((r, i) => ({ rank: i + 1, id: r.subjectId, name: m.get(r.subjectId)?.firstName ?? 'O\'yinchi', frame: m.get(r.subjectId)?.frame ?? null, badge: badgeEmoji(m.get(r.subjectId)?.badge) || null, score: r.score }));
}
