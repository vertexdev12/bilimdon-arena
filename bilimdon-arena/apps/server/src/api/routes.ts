import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, lt, sql, count } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { GAMES, miniAppLink, parseStartParam, getGame } from '@bilimdon/shared';
import { env, isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { requireAuth } from './auth';
import { registerAdminRoutes } from './admin';
import { registerArcadeRoutes } from './arcade';
import { checkSubscription } from '../modules/subscription';
import { hasAppPremium } from '../modules/users';
import { createSession, findByJoinCode, getSession, liveSessions } from '../modules/sessions';
import { cancelMatch, findMatch, searchingCounts } from '../modules/matchmaking';
import { top, weekKey, myGroups, globalRank } from '../modules/leaderboard';
import { getDaily, guessDaily, useDailyHint } from '../modules/daily';
import { changeCoins, InsufficientCoinsError } from '../modules/coins';
import { buyItem, equipItem, ShopError } from '../modules/shop';
import { referralStats } from '../modules/referral';
import { createStarsInvoiceLink, createTournamentInvoiceLink, getStarsProducts } from '../modules/payments';
import { getTournament, joinFree, listForUser, publicView, standings } from '../modules/tournaments';
import { tgApi } from '../modules/telegramApi';
import { claimQuest, listQuests } from '../modules/quests';
import { activateCoinsPlan, createLicenseInvoiceLink, myLicenses, setAutoRenew, unbindLicense } from '../modules/groupAccess';
import { getSetting } from '../modules/settings';
import { rooms } from '../realtime/rooms';

const bad = (msg: string, statusCode = 400) => Object.assign(new Error(msg), { statusCode });
/** Do'kon xatolarini 400 qilib qaytarish */
async function shopCall<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (e instanceof ShopError || e instanceof InsufficientCoinsError) throw bad(e.message);
    throw e;
  }
}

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
        badge: user.equippedBadge, skins: user.skins,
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
  /** kodni taxmin qilib topishga qarshi: 10 daqiqada 10 ta noto'g'ri urinish */
  const codeFails = new Map<number, { n: number; at: number }>();
  app.post('/api/sessions', async (req) => {
    const { user } = await requireAuth(req);
    const body = z.object({ gameSlug: z.string() }).parse(req.body);
    const sub = await checkSubscription(tgApi, user.id, { isTgPremium: user.isTgPremium });
    if (!sub.ok) throw bad('Avval majburiy kanallarga obuna bo\'ling', 403);
    const id = await createSession({ gameSlug: body.gameSlug, creatorId: user.id });
    const s = await getSession(id);
    return { id, joinCode: s?.joinCode ?? null, shareLink: miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'session', sessionId: id }) };
  });
  // Kod bilan qo'shilish: 6 xonali kod → sessiya (keyin odatdagidek WebSocket orqali o'rindiqqa o'tiriladi)
  app.post('/api/sessions/join-code', async (req) => {
    const { user } = await requireAuth(req);
    const body = z.object({ code: z.string().max(20) }).parse(req.body);
    const now = Date.now();
    const f = codeFails.get(user.id);
    if (f && now - f.at < 10 * 60_000 && f.n >= 10) throw bad("Ko'p noto'g'ri urinish. 10 daqiqadan keyin qayta urinib ko'ring.", 429);
    const s = await findByJoinCode(body.code);
    if (!s) {
      if (codeFails.size > 50_000) codeFails.clear();
      codeFails.set(user.id, f && now - f.at < 10 * 60_000 ? { n: f.n + 1, at: f.at } : { n: 1, at: now });
      throw bad("Kod topilmadi yoki o'yin allaqachon boshlangan", 404);
    }
    const sub = await checkSubscription(tgApi, user.id, { isTgPremium: user.isTgPremium });
    if (!sub.ok) throw bad('Avval majburiy kanallarga obuna bo\'ling', 403);
    return { id: s.id, gameSlug: s.gameSlug };
  });
  // Tasodifiy raqib: mijoz ~2 soniyada so'raydi, topilganda sessiya id qaytadi
  app.post('/api/matchmaking', async (req) => {
    const { user } = await requireAuth(req);
    const body = z.object({ gameSlug: z.string().max(40) }).parse(req.body);
    const sub = await checkSubscription(tgApi, user.id, { isTgPremium: user.isTgPremium });
    if (!sub.ok) throw bad('Avval majburiy kanallarga obuna bo\'ling', 403);
    try {
      return await findMatch({ id: user.id, name: user.firstName || "O'yinchi" }, body.gameSlug);
    } catch (e) { throw bad((e as Error).message, 400); }
  });
  app.delete('/api/matchmaking', async (req) => {
    const { user } = await requireAuth(req);
    cancelMatch(user.id);
    return { ok: true };
  });
  app.get('/api/matchmaking/counts', async (req) => {
    await requireAuth(req);
    return searchingCounts();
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
  // ───────── Botni o'z guruhida ishlatish (litsenziya) ─────────
  const licAddUrl = (id?: number) => `https://t.me/${env.BOT_USERNAME}?startgroup=${id ? `lic_${id}` : 'play'}&admin=delete_messages+pin_messages+invite_users`;
  const licView = async (userId: number) => {
    const cfg = await getSetting('groupAccess');
    const lics = await myLicenses(userId);
    return {
      enabled: cfg.enabled, monthlyStars: cfg.monthlyStars, dailyCoins: cfg.dailyCoins, trialDays: cfg.trialDays, addUrl: licAddUrl(),
      licenses: lics.map((l) => ({ ...l, addUrl: l.active && !l.group ? licAddUrl(l.id) : null })),
    };
  };
  app.get('/api/licenses', async (req) => {
    const { user } = await requireAuth(req);
    return { coins: user.coins, ...(await licView(user.id)) };
  });
  app.post('/api/licenses/stars', async (req) => {
    const { user } = await requireAuth(req);
    const b = z.object({ licenseId: z.number().int().optional() }).parse(req.body ?? {});
    return { invoiceLink: await createLicenseInvoiceLink(tgApi, user.id, b) };
  });
  app.post('/api/licenses/coins', async (req) => {
    const { user } = await requireAuth(req);
    const b = z.object({ licenseId: z.number().int().optional() }).parse(req.body ?? {});
    await activateCoinsPlan(user.id, b);
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, user.id) });
    return { coins: u?.coins ?? 0, ...(await licView(user.id)) };
  });
  app.post('/api/licenses/:id/auto', async (req) => {
    const { user } = await requireAuth(req);
    const id = z.coerce.number().int().parse((req.params as { id: string }).id);
    await setAutoRenew(user.id, id, z.object({ on: z.boolean() }).parse(req.body).on);
    return licView(user.id);
  });
  app.post('/api/licenses/:id/unbind', async (req) => {
    const { user } = await requireAuth(req);
    await unbindLicense(user.id, z.coerce.number().int().parse((req.params as { id: string }).id));
    return licView(user.id);
  });

  app.get('/api/groups/mine', async (req) => {
    const { user } = await requireAuth(req);
    const [groups, me] = await Promise.all([myGroups(user.id), globalRank(user.id)]);
    return { groups, globalRank: me };
  });

  // ───────── Kunlik so'z / vazifalar ─────────
  app.get('/api/daily/word', async (req) => getDaily((await requireAuth(req)).user.id));
  app.post('/api/daily/word/hint', async (req) => {
    const { user } = await requireAuth(req);
    return shopCall(() => useDailyHint(user.id));
  });
  app.post('/api/daily/word/guess', async (req) => {
    const { user } = await requireAuth(req);
    const { guess } = z.object({ guess: z.string().min(1).max(20) }).parse(req.body);
    return guessDaily(user.id, guess);
  });
  app.get('/api/quests', async (req) => {
    const { user } = await requireAuth(req);
    return { streakDays: user.streakDays, quests: await listQuests(user.id) };
  });
  app.post('/api/quests/claim', async (req) => {
    const { user } = await requireAuth(req);
    const { id } = z.object({ id: z.string().max(32) }).parse(req.body);
    const r = await claimQuest(tgApi, user.id, id);
    return { coins: r.balance, quests: await listQuests(user.id) };
  });

  // ───────── Hisob tarixi: tangalar (kirim/chiqim) va Stars to'lovlari ─────────
  app.get('/api/history', async (req) => {
    const { user } = await requireAuth(req);
    const q = z.object({ before: z.coerce.number().int().optional() }).parse(req.query);
    const coins = await db.select().from(schema.coinTransactions)
      .where(q.before ? and(eq(schema.coinTransactions.userId, user.id), lt(schema.coinTransactions.id, q.before)) : eq(schema.coinTransactions.userId, user.id))
      .orderBy(desc(schema.coinTransactions.id)).limit(50);
    const stars = q.before ? [] : await db.select().from(schema.payments).where(eq(schema.payments.userId, user.id)).orderBy(desc(schema.payments.id)).limit(50);
    const [tot] = await db.select({
      earned: sql<number>`coalesce(sum(case when ${schema.coinTransactions.amount} > 0 then ${schema.coinTransactions.amount} end), 0)::int`,
      spent: sql<number>`coalesce(-sum(case when ${schema.coinTransactions.amount} < 0 then ${schema.coinTransactions.amount} end), 0)::int`,
    }).from(schema.coinTransactions).where(eq(schema.coinTransactions.userId, user.id));
    const [st] = await db.select({ n: sql<number>`coalesce(sum(${schema.payments.stars}) filter (where ${schema.payments.status} = 'paid'), 0)::int` })
      .from(schema.payments).where(eq(schema.payments.userId, user.id));
    return {
      balance: user.coins, earned: tot?.earned ?? 0, spent: tot?.spent ?? 0, starsSpent: st?.n ?? 0,
      coins: coins.map((c) => ({ id: c.id, amount: c.amount, balanceAfter: c.balanceAfter, reason: c.reason, refType: c.refType, refId: c.refId, at: c.createdAt })),
      stars: stars.map((p) => ({ id: p.id, stars: p.stars, product: p.product, status: p.status, recurring: p.isRecurring, at: p.createdAt })),
      hasMore: coins.length === 50,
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
    const { itemId } = z.object({ itemId: z.string().max(64) }).parse(req.body);
    return shopCall(() => buyItem(user.id, itemId));
  });
  app.post('/api/shop/equip', async (req) => {
    const { user } = await requireAuth(req);
    const { itemId, on } = z.object({ itemId: z.string().max(64), on: z.boolean().default(true) }).parse(req.body);
    return shopCall(() => equipItem(user.id, itemId, on));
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
    const { referralRewardCoins } = await getSetting('economy');
    return { link: miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'referral', referrerId: user.id }), rewardCoins: referralRewardCoins, ...(await referralStats(user.id)) };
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
    const e = await db.query.tournamentEntries.findFirst({ where: and(eq(schema.tournamentEntries.tournamentId, id), eq(schema.tournamentEntries.userId, user.id)) });
    return {
      tournament: publicView(t, { players: rows.length, me: e
        ? { joined: true, played: e.played, score: e.score, place: e.place, attempts: e.attempts, allowedAttempts: e.allowedAttempts }
        : { joined: false, played: false, score: 0, place: null, attempts: 0, allowedAttempts: 0 } }),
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
