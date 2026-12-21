import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, sql, count } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { GAMES, miniAppLink, parseStartParam, getGame } from '@bilimdon/shared';
import { env, isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { requireAuth } from './auth';
import { checkSubscription, activeChannels, addChannel, removeChannel, setChannelActive } from '../modules/subscription';
import { getSetting, setSetting, DEFAULT_SETTINGS } from '../modules/settings';
import { hasAppPremium } from '../modules/users';
import { createSession, getSession, liveSessions } from '../modules/sessions';
import { top, weekKey } from '../modules/leaderboard';
import { getDaily, guessDaily } from '../modules/daily';
import { changeCoins } from '../modules/coins';
import { referralStats } from '../modules/referral';
import { createStarsInvoiceLink, getStarsProducts } from '../modules/payments';
import { tgApi } from '../modules/telegramApi';
import { rooms } from '../realtime/rooms';

const bad = (msg: string, statusCode = 400) => Object.assign(new Error(msg), { statusCode });

export async function registerRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({ ok: true, time: new Date().toISOString() }));

  // ───────── Profil ─────────
  app.get('/api/me', async (req) => {
    const { user, init } = await requireAuth(req);
    const sub = await checkSubscription(tgApi, user.id, { isTgPremium: user.isTgPremium });
    const sp = parseStartParam(init.startParam);
    return {
      user: {
        id: user.id, firstName: user.firstName, username: user.username, photoUrl: user.photoUrl,
        coins: user.coins, xp: user.xp, level: user.level, streakDays: user.streakDays,
        ratingChess: user.ratingChess, ratingXo: user.ratingXo, frame: user.equippedFrame,
        isPremium: hasAppPremium(user), premiumUntil: user.premiumUntil, favoriteGames: user.favoriteGames,
      },
      subscription: sub,
      startParam: sp,
      referralLink: miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'referral', referrerId: user.id }),
      onlineNow: rooms.onlineCount(),
    };
  });

  app.post('/api/subscription/check', async (req) => {
    const { user } = await requireAuth(req);
    return checkSubscription(tgApi, user.id, { force: true, isTgPremium: user.isTgPremium });
  });

  // ───────── O'yinlar ─────────
  app.get('/api/games', async () => {
    const overrides = await db.select().from(schema.gameTypes);
    const m = new Map(overrides.map((o) => [o.slug, o]));
    return GAMES.filter((g) => m.get(g.slug)?.isEnabled !== false).map((g) => ({ ...g, status: m.get(g.slug)?.status ?? g.status }));
  });

  app.post('/api/games/:slug/favorite', async (req) => {
    const { user } = await requireAuth(req);
    const { slug } = req.params as { slug: string };
    if (!getGame(slug)) throw bad('O\'yin topilmadi', 404);
    const fav = new Set(user.favoriteGames);
    fav.has(slug) ? fav.delete(slug) : fav.add(slug);
    await db.update(schema.users).set({ favoriteGames: [...fav] }).where(eq(schema.users.id, user.id));
    return { favoriteGames: [...fav] };
  });

  // ───────── Sessiyalar / Lobbi ─────────
  app.post('/api/sessions', async (req) => {
    const { user } = await requireAuth(req);
    const body = z.object({ gameSlug: z.string() }).parse(req.body);
    const sub = await checkSubscription(tgApi, user.id, { isTgPremium: user.isTgPremium });
    if (!sub.ok) throw bad('Avval majburiy kanallarga obuna bo\'ling', 403);
    const id = await createSession({ gameSlug: body.gameSlug, creatorId: user.id });
    return { id, shareLink: miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'session', sessionId: id }) };
  });
  app.get('/api/sessions/live', async (req) => {
    await requireAuth(req);
    return { online: rooms.onlineCount(), sessions: await liveSessions(30) };
  });
  app.get('/api/sessions/:id', async (req) => {
    await requireAuth(req);
    const s = await getSession((req.params as { id: string }).id);
    if (!s) throw bad('Sessiya topilmadi', 404);
    return { id: s.id, gameSlug: s.gameSlug, status: s.status, chatId: s.chatId };
  });
  app.get('/api/online', async (req) => {
    await requireAuth(req);
    const ids = rooms.onlineUserIds().slice(0, 50);
    if (!ids.length) return { count: 0, users: [] };
    const us = await db.select({ id: schema.users.id, firstName: schema.users.firstName, level: schema.users.level })
      .from(schema.users).where(sql`${schema.users.id} in ${ids}`);
    return { count: rooms.onlineCount(), users: us };
  });

  // ───────── Reytinglar ─────────
  app.get('/api/leaderboard', async (req) => {
    await requireAuth(req);
    const q = z.object({
      scope: z.enum(['global', 'weekly', 'game', 'group', 'group_league']).default('weekly'),
      game: z.string().optional(), groupId: z.coerce.number().optional(),
    }).parse(req.query);
    return { period: q.scope === 'global' || q.scope === 'game' ? 'all' : weekKey(), rows: await top({ scope: q.scope, gameSlug: q.game, groupId: q.groupId }) };
  });

  // ───────── Kunlik so'z / vazifalar ─────────
  app.get('/api/daily/word', async (req) => getDaily((await requireAuth(req)).user.id));
  app.post('/api/daily/word/guess', async (req) => {
    const { user } = await requireAuth(req);
    const { guess } = z.object({ guess: z.string().min(1).max(20) }).parse(req.body);
    return guessDaily(user.id, guess);
  });
  app.get('/api/quests', async (req) => {
    const { user } = await requireAuth(req);
    const day = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    const dp = await db.query.dailyProgress.findFirst({ where: and(eq(schema.dailyProgress.userId, user.id), eq(schema.dailyProgress.day, day)) });
    return {
      streakDays: user.streakDays,
      quests: [
        { id: 'play3', title: '3 ta o\'yin o\'ynang', progress: Math.min(dp?.gamesPlayed ?? 0, 3), goal: 3, reward: 30 },
        { id: 'daily_word', title: 'Kunlik so\'zni toping', progress: dp?.wordSolved ? 1 : 0, goal: 1, reward: 20 },
      ],
    };
  });

  // ───────── Do'kon ─────────
  app.get('/api/shop', async (req) => {
    const { user } = await requireAuth(req);
    const items = await db.select().from(schema.shopItems).where(eq(schema.shopItems.isActive, true)).orderBy(asc(schema.shopItems.sort));
    const owned = await db.select().from(schema.userItems).where(eq(schema.userItems.userId, user.id));
    return { coins: user.coins, items, owned, starsProducts: await getStarsProducts() };
  });
  app.post('/api/shop/buy', async (req) => {
    const { user } = await requireAuth(req);
    const { itemId } = z.object({ itemId: z.string() }).parse(req.body);
    const item = await db.query.shopItems.findFirst({ where: and(eq(schema.shopItems.id, itemId), eq(schema.shopItems.isActive, true)) });
    if (!item?.priceCoins) throw bad('Bu mahsulot tangaga sotilmaydi');
    const isConsumable = item.category === 'boost';
    if (!isConsumable && (await db.query.userItems.findFirst({ where: and(eq(schema.userItems.userId, user.id), eq(schema.userItems.itemId, itemId)) }))) throw bad('Sizda allaqachon bor');
    const { balance } = await changeCoins({ userId: user.id, amount: -item.priceCoins, reason: 'purchase', refType: 'shop_item', refId: itemId });
    await db.insert(schema.userItems).values({ userId: user.id, itemId })
      .onConflictDoUpdate({ target: [schema.userItems.userId, schema.userItems.itemId], set: { quantity: sql`${schema.userItems.quantity} + 1` } });
    return { coins: balance };
  });
  app.post('/api/shop/equip', async (req) => {
    const { user } = await requireAuth(req);
    const { itemId } = z.object({ itemId: z.string() }).parse(req.body);
    const own = await db.query.userItems.findFirst({ where: and(eq(schema.userItems.userId, user.id), eq(schema.userItems.itemId, itemId)) });
    if (!own) throw bad('Bu buyum sizda yo\'q');
    if (itemId.startsWith('frame_')) await db.update(schema.users).set({ equippedFrame: itemId }).where(eq(schema.users.id, user.id));
    await db.update(schema.userItems).set({ equipped: true }).where(and(eq(schema.userItems.userId, user.id), eq(schema.userItems.itemId, itemId)));
    return { ok: true };
  });

  // ───────── Telegram Stars ─────────
  app.post('/api/payments/invoice', async (req) => {
    const { user } = await requireAuth(req);
    const { sku, giftToId } = z.object({ sku: z.string(), giftToId: z.number().int().optional() }).parse(req.body);
    return { link: await createStarsInvoiceLink(tgApi, user.id, sku, giftToId) };
  });

  // ───────── Referal ─────────
  app.get('/api/referrals', async (req) => {
    const { user } = await requireAuth(req);
    return { link: miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'referral', referrerId: user.id }), ...(await referralStats(user.id)) };
  });

  // ───────── Turnirlar ─────────
  app.get('/api/tournaments', async (req) => {
    await requireAuth(req);
    return db.select().from(schema.tournaments).where(sql`${schema.tournaments.endsAt} > now()`).orderBy(asc(schema.tournaments.startsAt)).limit(20);
  });

  // ───────── UGC (shaxsiy testlar) ─────────
  app.post('/api/ugc/quizzes', async (req) => {
    const { user } = await requireAuth(req);
    const body = z.object({
      title: z.string().min(3).max(80),
      allowedChatId: z.number().int().optional(),
      questions: z.array(z.object({ text: z.string().min(3).max(300), options: z.array(z.string().min(1).max(80)).min(2).max(4), correct: z.number().int().min(0).max(3) })).min(3).max(30),
    }).parse(req.body);
    const [{ n }] = await db.select({ n: count() }).from(schema.userCustomQuizzes).where(eq(schema.userCustomQuizzes.userId, user.id));
    if (!hasAppPremium(user) && Number(n) >= 3) throw bad('Bepul tarifda 3 tagacha test. Premium — cheksiz.', 402);
    const code = randomBytes(5).toString('base64url');
    const [quiz] = await db.insert(schema.quizzes).values({ title: body.title, subject: 'custom', ownerId: user.id, isPublic: false, inviteCode: code }).returning();
    await db.insert(schema.questions).values(body.questions.map((q) => ({ quizId: quiz!.id, text: q.text, options: q.options, correctIndex: Math.min(q.correct, q.options.length - 1) })));
    await db.insert(schema.userCustomQuizzes).values({ userId: user.id, quizId: quiz!.id, allowedChatId: body.allowedChatId });
    return { code, groupCommand: `/mytest ${code}`, link: miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'quiz', code }) };
  });

  // ───────── Admin ─────────
  const requireAdmin = async (req: Parameters<typeof requireAuth>[0]) => {
    const ctx = await requireAuth(req);
    if (!isAdmin(ctx.user.id)) throw bad('Ruxsat yo\'q', 403);
    return ctx;
  };
  app.get('/api/admin/settings', async (req) => {
    await requireAdmin(req);
    return { subscription: await getSetting('subscription'), economy: await getSetting('economy'), channels: await activeChannels() };
  });
  app.put('/api/admin/settings/:key', async (req) => {
    await requireAdmin(req);
    const key = (req.params as { key: string }).key as keyof typeof DEFAULT_SETTINGS;
    if (!(key in DEFAULT_SETTINGS)) throw bad('Noma\'lum kalit', 404);
    return setSetting(key, req.body as never);
  });
  app.post('/api/admin/channels', async (req) => {
    await requireAdmin(req);
    const b = z.object({ chatId: z.number().int(), title: z.string(), username: z.string().optional(), inviteLink: z.string().url().optional() }).parse(req.body);
    return addChannel(b);
  });
  app.patch('/api/admin/channels/:id', async (req) => {
    await requireAdmin(req);
    await setChannelActive(Number((req.params as { id: string }).id), z.object({ isActive: z.boolean() }).parse(req.body).isActive);
    return { ok: true };
  });
  app.delete('/api/admin/channels/:id', async (req) => {
    await requireAdmin(req);
    await removeChannel(Number((req.params as { id: string }).id));
    return { ok: true };
  });
  app.post('/api/admin/tournaments', async (req) => {
    await requireAdmin(req);
    const b = z.object({
      title: z.string(), gameSlug: z.string(), kind: z.enum(['timed', 'daily_challenge', 'sponsored']).default('timed'),
      startsAt: z.coerce.date(), endsAt: z.coerce.date(), entryFeeCoins: z.number().int().min(0).default(0),
      prizes: z.array(z.object({ place: z.number().int(), coins: z.number().int().optional(), premiumDays: z.number().int().optional(), item: z.string().optional() })).default([]),
      boostsAllowed: z.boolean().default(false), sponsorName: z.string().optional(), sponsorLogoUrl: z.string().url().optional(), sponsorUrl: z.string().url().optional(),
    }).parse(req.body);
    const [t] = await db.insert(schema.tournaments).values(b).returning();
    return t;
  });
  app.get('/api/admin/stats', async (req) => {
    await requireAdmin(req);
    const [u] = await db.select({ n: count() }).from(schema.users);
    const [g] = await db.select({ n: count() }).from(schema.groups);
    const [p] = await db.select({ n: count(), stars: sql<number>`coalesce(sum(${schema.payments.stars}),0)` }).from(schema.payments);
    const recent = await db.select().from(schema.payments).orderBy(desc(schema.payments.createdAt)).limit(10);
    return { users: u!.n, groups: g!.n, payments: p!.n, stars: p!.stars, online: rooms.onlineCount(), recent };
  });
}
