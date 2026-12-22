import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, sql, count } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { GAMES, miniAppLink, parseStartParam, getGame } from '@bilimdon/shared';
import { env, isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { requireAuth } from './auth';
import { registerAdminRoutes } from './admin';
import { registerArcadeRoutes } from './arcade';
import { checkSubscription } from '../modules/subscription';
import { hasAppPremium } from '../modules/users';
import { createSession, getSession, liveSessions } from '../modules/sessions';
import { top, weekKey, myGroups, globalRank } from '../modules/leaderboard';
import { getDaily, guessDaily } from '../modules/daily';
import { changeCoins } from '../modules/coins';
import { referralStats } from '../modules/referral';
import { createStarsInvoiceLink, createTournamentInvoiceLink, getStarsProducts } from '../modules/payments';
import { getTournament, joinFree, listForUser, publicView, standings } from '../modules/tournaments';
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
        isAdmin: isAdmin(user.id),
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
    return GAMES.filter((g) => m.get(g.slug)?.isEnabled !== false);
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
      scope: z.enum(['global', 'weekly', 'game', 'game_best', 'group', 'group_league']).default('weekly'),
      game: z.string().optional(), groupId: z.coerce.number().optional(),
    }).parse(req.query);
    return { period: ['global', 'game', 'game_best'].includes(q.scope) ? 'all' : weekKey(), rows: await top({ scope: q.scope, gameSlug: q.game, groupId: q.groupId }) };
  });
  /** Guruhlarim: o'zim o'ynagan guruhlar reytingi (barcha vaqt) + umumiy reytingdagi o'rnim */
  app.get('/api/groups/mine', async (req) => {
    const { user } = await requireAuth(req);
    const [groups, me] = await Promise.all([myGroups(user.id), globalRank(user.id)]);
    return { groups, globalRank: me };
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
    const { user } = await requireAuth(req);
    return { tournaments: await listForUser(user.id) };
  });
  app.get('/api/tournaments/:id', async (req) => {
    const { user } = await requireAuth(req);
    const id = z.coerce.number().int().parse((req.params as { id: string }).id);
    const t = await getTournament(id);
    if (!t) throw bad('Turnir topilmadi', 404);
    const rows = await standings(id, 100);
    const me = rows.find((r) => r.userId === user.id);
    return {
      tournament: publicView(t, { players: rows.length, me: me ? { joined: true, played: me.played, score: me.score, place: me.place } : { joined: false, played: false, score: 0, place: null } }),
      standings: rows.map(({ rank, userId, name, score, timeMs }) => ({ rank, id: userId, name, score, timeMs })),
      playLink: `https://t.me/${env.BOT_USERNAME}?start=t_${id}`,
    };
  });
  /** Qo'shilish: bepul — darhol; pullik — Stars invoice havolasi (Mini App: WebApp.openInvoice) */
  app.post('/api/tournaments/:id/join', async (req) => {
    const { user } = await requireAuth(req);
    const id = z.coerce.number().int().parse((req.params as { id: string }).id);
    const t = await getTournament(id);
    if (!t) throw bad('Turnir topilmadi', 404);
    if (t.entryFeeStars > 0) return { invoiceLink: await createTournamentInvoiceLink(tgApi, user.id, id) };
    await joinFree(id, user.id);
    return { joined: true };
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

  await registerArcadeRoutes(app);
  await registerAdminRoutes(app);
}
