/** Admin panel API: statistika, foydalanuvchilar nazorati, Premium, tangalar, narxlar, sozlamalar. ADMIN_IDS orqali. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { WORD_GAMES, addCustomWords, builtInCount, deleteCustomWord, listCustomWords, listMisses, resolveMisses } from '../modules/wordbank';
import { and, asc, count, desc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import { isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { requireAuth } from './auth';
import { activeChannels, addChannel, removeChannel, setChannelActive } from '../modules/subscription';
import { extendGroup, groupAccess, invalidateGroupAccess, setGroupBlocked, setGroupFree } from '../modules/groupAccess';
import { parseChannelRef } from '../bot/admin';
import { addChannelTask, deleteChannelTask, listChannelTasks, updateChannelTask } from '../modules/quests';
import { getSetting, setSetting, TIMED_GAMES } from '../modules/settings';
import { addPremiumDays, hasAppPremium, invalidateUser } from '../modules/users';
import { changeCoins } from '../modules/coins';
import { rooms } from '../realtime/rooms';
import { tgApi } from '../modules/telegramApi';
import { MAX_ATTEMPTS, TOURNAMENT_GAMES, cancelTournament, createTournament, finishTournament, listForAdmin, standings } from '../modules/tournaments';

const bad = (msg: string, statusCode = 400) => Object.assign(new Error(msg), { statusCode });
const idParam = (req: FastifyRequest) => z.coerce.number().int().parse((req.params as { id: string }).id);

async function requireAdmin(req: FastifyRequest) {
  const ctx = await requireAuth(req);
  if (!isAdmin(ctx.user.id)) throw bad("Ruxsat yo'q", 403);
  return ctx;
}

/** Sonni butunga yaxlitlab [min, max] oralig'iga keltiradi (bo'sh yoki noto'g'ri qiymat → min). */
const clampInt = (min: number, max: number) => z.coerce.number().catch(min).transform((v) => Math.min(max, Math.max(min, Math.round(Number.isFinite(v) ? v : min))));

const SETTINGS_SCHEMAS = {
  subscription: z.object({
    enabled: z.boolean(), exemptTelegramPremium: z.boolean(), exemptAppPremium: z.boolean(), checkInGroups: z.boolean(),
  }).partial(),
  economy: z.object({
    dailyCoinCap: z.number().int().min(0).max(100_000),
    referralRewardCoins: z.number().int().min(0).max(100_000),
    premiumMonthlyStars: z.number().int().min(1).max(10_000),
  }).partial(),
  groupAccess: z.object({
    enabled: z.boolean(), monthlyStars: clampInt(1, 10_000), dailyCoins: clampInt(1, 1_000_000), trialDays: clampInt(0, 90),
  }).partial(),
  // Vaqtlar: chegaradan tashqari qiymat rad etilmaydi — eng yaqin ruxsat etilgan qiymatga keltiriladi
  timing: z.object({
    answerSec: z.object(Object.fromEntries(TIMED_GAMES.map((g) => [g, clampInt(2, 120)]))).partial(),
    pauseSec: clampInt(1, 30),
    voteSec: clampInt(3, 60),
    soztopSec: clampInt(30, 600),
    zanjirTurnSec: clampInt(5, 120),
    zanjirJoinSec: clampInt(10, 180),
  }).partial(),
} as const;

const userView = (u: typeof schema.users.$inferSelect) => ({
  id: u.id, firstName: u.firstName, lastName: u.lastName, username: u.username, coins: u.coins, xp: u.xp, level: u.level,
  streakDays: u.streakDays, isPremium: hasAppPremium(u), premiumUntil: u.premiumUntil, isTgPremium: u.isTgPremium,
  isBanned: u.isBanned, isAdmin: isAdmin(u.id), lastSeenAt: u.lastSeenAt, createdAt: u.createdAt,
});

/** @kanal / havola / -100... → kanal ma'lumoti; bot kanalda admin bo'lishi shart (a'zolikni tekshirish uchun) */
async function resolveChannel(ref: string) {
  const id = parseChannelRef(ref);
  if (id === null) throw bad("Havolani tushunmadim. Masalan: @kanal yoki https://t.me/kanal");
  const chat = await tgApi.getChat(id).catch(() => null);
  if (!chat) throw bad("Kanal topilmadi. Botni kanalga admin qilib, qayta urinib ko'ring.");
  const me = await tgApi.getMe();
  const m = await tgApi.getChatMember(chat.id, me.id).catch(() => null);
  if (m?.status !== 'administrator') throw bad(`Avval botni kanalga admin qiling (@${me.username}).`);
  const username = 'username' in chat ? chat.username : undefined;
  let inviteLink = 'invite_link' in chat ? chat.invite_link : undefined;
  if (!username && !inviteLink) inviteLink = await tgApi.exportChatInviteLink(chat.id).catch(() => undefined);
  return { chatId: chat.id, title: 'title' in chat ? chat.title ?? 'Kanal' : 'Kanal', username, inviteLink };
}

export async function registerAdminRoutes(app: FastifyInstance) {
  // ───────── Statistika ─────────
  app.get('/api/admin/stats', async (req) => {
    await requireAdmin(req);
    const [u] = await db.select({ n: count() }).from(schema.users);
    const [today] = await db.select({ n: count() }).from(schema.users).where(sql`${schema.users.createdAt} > now() - interval '1 day'`);
    const [active] = await db.select({ n: count() }).from(schema.users).where(sql`${schema.users.lastSeenAt} > now() - interval '1 day'`);
    const [prem] = await db.select({ n: count() }).from(schema.users).where(gt(schema.users.premiumUntil, new Date()));
    const [banned] = await db.select({ n: count() }).from(schema.users).where(eq(schema.users.isBanned, true));
    const [g] = await db.select({ n: count() }).from(schema.groups).where(eq(schema.groups.isActive, true));
    const [gp] = await db.select({ n: count() }).from(schema.groups).where(gt(schema.groups.paidUntil, new Date()));
    const [p] = await db.select({ n: count(), stars: sql<number>`coalesce(sum(${schema.payments.stars}),0)::int` }).from(schema.payments);
    const recent = await db.select().from(schema.payments).orderBy(desc(schema.payments.createdAt)).limit(10);
    return {
      users: u!.n, newToday: today!.n, active24h: active!.n, premium: prem!.n, banned: banned!.n,
      groups: g!.n, paidGroups: gp!.n, payments: p!.n, stars: p!.stars, online: rooms.onlineCount(), recent,
    };
  });

  // ───────── Foydalanuvchilar ─────────
  app.get('/api/admin/users', async (req) => {
    await requireAdmin(req);
    const q = z.object({
      q: z.string().trim().max(64).default(''),
      filter: z.enum(['all', 'premium', 'banned']).default('all'),
      page: z.coerce.number().int().min(0).default(0),
    }).parse(req.query);
    const term = q.q.replace(/^@/, '');
    const conds = [];
    if (term) conds.push(/^\d+$/.test(term) ? eq(schema.users.id, Number(term)) : or(ilike(schema.users.firstName, `%${term}%`), ilike(schema.users.username, `%${term}%`)));
    if (q.filter === 'premium') conds.push(gt(schema.users.premiumUntil, new Date()));
    if (q.filter === 'banned') conds.push(eq(schema.users.isBanned, true));
    const where = conds.length ? sql.join(conds.map((c) => sql`(${c})`), sql` and `) : undefined;
    const rows = await db.select().from(schema.users).where(where).orderBy(desc(schema.users.lastSeenAt)).limit(30).offset(q.page * 30);
    return { page: q.page, users: rows.map(userView), hasMore: rows.length === 30 };
  });

  app.get('/api/admin/users/:id', async (req) => {
    await requireAdmin(req);
    const id = idParam(req);
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
    if (!u) throw bad('Foydalanuvchi topilmadi', 404);
    const tx = await db.select().from(schema.coinTransactions).where(eq(schema.coinTransactions.userId, id)).orderBy(desc(schema.coinTransactions.createdAt)).limit(20);
    const pays = await db.select().from(schema.payments).where(eq(schema.payments.userId, id)).orderBy(desc(schema.payments.createdAt)).limit(10);
    return { user: userView(u), transactions: tx, payments: pays };
  });

  app.post('/api/admin/users/:id/coins', async (req) => {
    const { user: admin } = await requireAdmin(req);
    const id = idParam(req);
    const b = z.object({ amount: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0), note: z.string().max(100).optional() }).parse(req.body);
    const res = await changeCoins({ userId: id, amount: b.amount, reason: 'admin_adjust', refType: 'admin', refId: `${admin.id}${b.note ? `:${b.note}` : ''}` });
    return { balance: res.balance };
  });

  app.post('/api/admin/users/:id/premium', async (req) => {
    await requireAdmin(req);
    const id = idParam(req);
    const { days } = z.object({ days: z.number().int().min(-3650).max(3650) }).parse(req.body);
    if (days > 0) await addPremiumDays(id, days);
    else await db.update(schema.users).set({ premiumUntil: null }).where(eq(schema.users.id, id)); // 0 yoki manfiy — Premium bekor
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
    if (!u) throw bad('Foydalanuvchi topilmadi', 404);
    return { user: userView(u) };
  });

  app.post('/api/admin/users/:id/ban', async (req) => {
    const { user: admin } = await requireAdmin(req);
    const id = idParam(req);
    const { banned } = z.object({ banned: z.boolean() }).parse(req.body);
    if (banned && (id === admin.id || isAdmin(id))) throw bad("Adminni bloklab bo'lmaydi");
    const [u] = await db.update(schema.users).set({ isBanned: banned }).where(eq(schema.users.id, id)).returning();
    invalidateUser(id);
    if (!u) throw bad('Foydalanuvchi topilmadi', 404);
    return { user: userView(u) };
  });

  // ───────── Do'kon narxlari ─────────
  app.get('/api/admin/shop', async (req) => {
    await requireAdmin(req);
    return { items: await db.select().from(schema.shopItems).orderBy(asc(schema.shopItems.sort)) };
  });

  app.patch('/api/admin/shop/:id', async (req) => {
    await requireAdmin(req);
    const id = z.string().max(64).parse((req.params as { id: string }).id);
    const b = z.object({
      title: z.string().min(1).max(80),
      priceCoins: z.number().int().min(0).max(1_000_000).nullable(),
      priceStars: z.number().int().min(1).max(100_000).nullable(),
      isActive: z.boolean(),
    }).partial().parse(req.body);
    const [item] = await db.update(schema.shopItems).set(b).where(eq(schema.shopItems.id, id)).returning();
    if (!item) throw bad('Mahsulot topilmadi', 404);
    return { item };
  });

  // ───────── Sozlamalar (obuna, iqtisod: Premium narxi, kunlik tanga limiti, referal mukofoti) ─────────
  app.get('/api/admin/settings', async (req) => {
    await requireAdmin(req);
    return { subscription: await getSetting('subscription'), economy: await getSetting('economy'), timing: await getSetting('timing'), groupAccess: await getSetting('groupAccess'), channels: await activeChannels() };
  });
  app.put('/api/admin/settings/:key', async (req) => {
    await requireAdmin(req);
    const key = (req.params as { key: string }).key;
    if (key === 'timing') {
      const b = SETTINGS_SCHEMAS.timing.parse(req.body);
      const cur = await getSetting('timing');
      return setSetting('timing', { ...b, answerSec: { ...cur.answerSec, ...(b.answerSec as Record<string, number> | undefined) } });
    }
    if (key !== 'subscription' && key !== 'economy' && key !== 'groupAccess') throw bad("Noma'lum kalit", 404);
    return setSetting(key, SETTINGS_SCHEMAS[key].parse(req.body));
  });

  // ───────── O'yin so'zlari (So'z top / So'z zanjiri) ─────────
  app.get('/api/admin/words', async (req) => {
    await requireAdmin(req);
    const game = z.enum(WORD_GAMES).parse((req.query as { game?: string }).game);
    return { game, builtIn: builtInCount(game), words: await listCustomWords(game) };
  });
  app.post('/api/admin/words', async (req) => {
    const admin = await requireAdmin(req);
    const b = z.object({ game: z.enum(WORD_GAMES), words: z.array(z.string().max(60)).min(1).max(2000) }).parse(req.body);
    return addCustomWords(b.game, b.words, admin.user.id);
  });
  // Lug'atda topilmagan so'zlar (So'z zanjiri): ko'p aytilganlari boshida
  app.get('/api/admin/words/misses', async (req) => {
    await requireAdmin(req);
    return { misses: await listMisses() };
  });
  app.post('/api/admin/words/misses', async (req) => {
    const admin = await requireAdmin(req);
    const b = z.object({ words: z.array(z.string().max(60)).min(1).max(500), approve: z.boolean() }).parse(req.body);
    return resolveMisses(b.words, b.approve, admin.user.id);
  });
  app.delete('/api/admin/words/:id', async (req) => {
    await requireAdmin(req);
    await deleteCustomWord(Number((req.params as { id: string }).id));
    return { ok: true };
  });

  // ───────── Majburiy obuna kanallari ─────────
  app.post('/api/admin/channels', async (req) => {
    await requireAdmin(req);
    const b = z.object({ chatId: z.number().int(), title: z.string(), username: z.string().optional(), inviteLink: z.string().url().optional() }).parse(req.body);
    return addChannel(b);
  });
  /** Oson yo'l: @username yoki t.me havolasi — server kanalni topadi va bot adminligini tekshiradi */
  app.post('/api/admin/channels/by-ref', async (req) => {
    await requireAdmin(req);
    const { ref } = z.object({ ref: z.string().min(2).max(200) }).parse(req.body);
    const ch = await resolveChannel(ref);
    try {
      return await addChannel({ chatId: ch.chatId, title: ch.title, username: ch.username, inviteLink: ch.inviteLink });
    } catch (e) { throw bad((e as Error).message); }
  });

  // ───────── Vazifalar: "kanalga obuna bo'ling" (bir martalik mukofot) ─────────
  app.get('/api/admin/tasks', async (req) => {
    await requireAdmin(req);
    const tasks = await listChannelTasks();
    const claims = tasks.length ? await db.select({ id: schema.channelTaskClaims.taskId, n: count() }).from(schema.channelTaskClaims).groupBy(schema.channelTaskClaims.taskId) : [];
    const n = new Map(claims.map((c) => [c.id, c.n]));
    return { tasks: tasks.map((t) => ({ ...t, claims: n.get(t.id) ?? 0 })) };
  });
  app.post('/api/admin/tasks', async (req) => {
    await requireAdmin(req);
    const b = z.object({ ref: z.string().min(2).max(200), title: z.string().max(80).optional(), rewardCoins: z.coerce.number().int().min(1).max(100_000) }).parse(req.body);
    const ch = await resolveChannel(b.ref);
    const url = ch.username ? `https://t.me/${ch.username}` : ch.inviteLink;
    if (!url) throw bad("Kanal havolasini olib bo'lmadi");
    return addChannelTask({ chatId: ch.chatId, title: b.title?.trim() || `«${ch.title}» kanaliga obuna bo'ling`, url, rewardCoins: b.rewardCoins });
  });
  app.patch('/api/admin/tasks/:id', async (req) => {
    await requireAdmin(req);
    const b = z.object({ rewardCoins: z.coerce.number().int().min(1).max(100_000).optional(), isActive: z.boolean().optional(), title: z.string().min(2).max(80).optional() }).parse(req.body);
    return updateChannelTask(idParam(req), b);
  });
  app.delete('/api/admin/tasks/:id', async (req) => {
    await requireAdmin(req);
    await deleteChannelTask(idParam(req));
    return { ok: true };
  });
  app.patch('/api/admin/channels/:id', async (req) => {
    await requireAdmin(req);
    await setChannelActive(idParam(req), z.object({ isActive: z.boolean() }).parse(req.body).isActive);
    return { ok: true };
  });
  app.delete('/api/admin/channels/:id', async (req) => {
    await requireAdmin(req);
    await removeChannel(idParam(req));
    return { ok: true };
  });

  // ───────── Guruhlar: obuna holati, bepul kirish, muddat qo'shish ─────────
  app.get('/api/admin/groups', async (req) => {
    await requireAdmin(req);
    const q = z.object({ q: z.string().max(64).optional(), filter: z.enum(['all', 'paid', 'free', 'expired', 'blocked']).default('all') }).parse(req.query);
    // bloklanganlar ro'yxatida bot chiqarib yuborilgan guruhlar ham ko'rinadi (blokdan chiqarish mumkin bo'lsin)
    const conds = [q.filter === 'blocked' ? eq(schema.groups.isBlocked, true) : eq(schema.groups.isActive, true)];
    if (q.q) {
      const s = q.q.trim().replace(/^@/, '');
      conds.push(or(ilike(schema.groups.title, `%${s}%`), ilike(schema.groups.username, `%${s}%`), sql`${schema.groups.id}::text = ${s}`)!);
    }
    if (q.filter === 'free') conds.push(eq(schema.groups.isFree, true));
    const rows = await db.select().from(schema.groups).where(and(...conds)).orderBy(desc(schema.groups.createdAt)).limit(q.filter === 'all' ? 100 : 500);
    const owners = new Map((await db.select({ id: schema.users.id, name: schema.users.firstName, username: schema.users.username }).from(schema.users)
      .innerJoin(schema.groupLicenses, eq(schema.groupLicenses.ownerId, schema.users.id))).map((u) => [u.id, u]));
    const adderIds = [...new Set(rows.flatMap((g) => (g.addedBy ? [g.addedBy] : [])))];
    const adders = new Map((adderIds.length ? await db.select({ id: schema.users.id, name: schema.users.firstName, username: schema.users.username })
      .from(schema.users).where(inArray(schema.users.id, adderIds)) : []).map((u) => [u.id, u]));
    const out = await Promise.all(rows.map(async (g) => {
      const a = await groupAccess(g.id);
      const o = a.ownerId ? owners.get(a.ownerId) : null;
      return {
        id: g.id, title: g.title, username: g.username, isFree: g.isFree, isBlocked: g.isBlocked, addedBy: (g.addedBy && adders.get(g.addedBy)) || null, paidUntil: g.paidUntil, createdAt: g.createdAt, access: a.kind, until: a.until,
        plan: a.plan ?? null, owner: o ? { id: o.id, name: o.name, username: o.username } : null,
      };
    }));
    const filtered = q.filter === 'expired' ? out.filter((g) => g.access === 'expired') : q.filter === 'paid' ? out.filter((g) => g.access === 'paid') : out;
    return { groups: filtered.slice(0, 100), settings: await getSetting('groupAccess') };
  });
  app.post('/api/admin/groups/:id', async (req) => {
    await requireAdmin(req);
    const id = idParam(req);
    const b = z.object({ isFree: z.boolean().optional(), isBlocked: z.boolean().optional(), addDays: z.number().int().min(-365).max(365).optional() }).parse(req.body);
    if (b.isBlocked !== undefined && !(await setGroupBlocked(id, b.isBlocked))) throw bad('Guruh topilmadi', 404);
    if (b.isFree !== undefined) await setGroupFree(id, b.isFree);
    if (b.addDays) await extendGroup(id, b.addDays);
    invalidateGroupAccess(id);
    return { ok: true, access: await groupAccess(id) };
  });

  // ───────── Turnirlar ─────────
  // ───────── Turnirlar: admin yaratadi, o'yinni, Stars narxini va sovrinlarni belgilaydi ─────────
  app.get('/api/admin/tournaments', async (req) => {
    await requireAdmin(req);
    return { games: TOURNAMENT_GAMES, tournaments: await listForAdmin() };
  });
  app.post('/api/admin/tournaments', async (req) => {
    await requireAdmin(req);
    const b = z.object({
      title: z.string().trim().min(3).max(60),
      gameSlug: z.enum(TOURNAMENT_GAMES),
      startsAt: z.coerce.date(), endsAt: z.coerce.date(),
      entryFeeStars: z.number().int().min(0).max(10_000).default(0),
      prizes: z.array(z.object({
        place: z.number().int().min(1).max(100), coins: z.number().int().min(0).max(1_000_000).optional(),
        premiumDays: z.number().int().min(0).max(365).optional(), stars: z.number().int().min(0).max(100_000).optional(),
      })).max(20).default([]),
      maxAttempts: z.number().int().min(1).max(MAX_ATTEMPTS).default(MAX_ATTEMPTS),
      sponsorName: z.string().max(60).optional(), sponsorUrl: z.string().url().optional(),
    }).parse(req.body);
    return createTournament(b);
  });
  // ───────── Stars sovrinlari: admin qo'lda yuboradi va belgilaydi ─────────
  app.get('/api/admin/star-prizes', async (req) => {
    await requireAdmin(req);
    const rows = await db.select({ p: schema.starPrizes, name: schema.users.firstName, username: schema.users.username, tournament: schema.tournaments.title })
      .from(schema.starPrizes).innerJoin(schema.users, eq(schema.users.id, schema.starPrizes.userId))
      .innerJoin(schema.tournaments, eq(schema.tournaments.id, schema.starPrizes.tournamentId))
      .orderBy(asc(schema.starPrizes.status), desc(schema.starPrizes.id)).limit(200);
    return { prizes: rows.map((r) => ({ ...r.p, name: r.name, username: r.username, tournament: r.tournament })) };
  });
  app.post('/api/admin/star-prizes/:id', async (req) => {
    await requireAdmin(req);
    const { paid } = z.object({ paid: z.boolean() }).parse(req.body);
    await db.update(schema.starPrizes).set({ status: paid ? 'paid' : 'pending', paidAt: paid ? new Date() : null }).where(eq(schema.starPrizes.id, idParam(req)));
    return { ok: true };
  });
  app.get('/api/admin/tournaments/:id', async (req) => {
    await requireAdmin(req);
    return { standings: await standings(idParam(req), 200) };
  });
  /** Muddatidan oldin yakunlash: o'rinlar va sovrinlar beriladi */
  app.post('/api/admin/tournaments/:id/finish', async (req) => {
    await requireAdmin(req);
    const r = await finishTournament(idParam(req), tgApi);
    if (!r) throw bad('Turnir allaqachon yakunlangan yoki bekor qilingan');
    return { ok: true, winners: r.winners };
  });
  /** Bekor qilish: Stars bilan kirganlarga to'lov qaytariladi */
  app.post('/api/admin/tournaments/:id/cancel', async (req) => {
    await requireAdmin(req);
    return cancelTournament(idParam(req), tgApi);
  });
}
