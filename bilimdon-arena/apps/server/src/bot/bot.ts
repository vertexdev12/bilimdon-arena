import { Bot, InlineKeyboard, type Context } from 'grammy';
import { sequentialize } from '@grammyjs/runner';
import { autoRetry } from '@grammyjs/auto-retry';
import { eq } from 'drizzle-orm';
import { encodeStartParam, getGame, miniAppLink, parseStartParam, SUPPORT_URL, SUPPORT_USERNAME } from '@bilimdon/shared';
import { activateCoinsPlan, bindLicense, createLicenseInvoiceLink, fmtDate, fmtDateTime, groupAccess, isGroupBlocked, LicenseError, migrateGroup, myLicenses, setAutoRenew, setGroupBlockedHandler, setGroupFree, type LicenseView } from '../modules/groupAccess';
import { notifyPlayerJoined, sessionWebApp } from '../modules/invites';
import { env, isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { getUser, upsertUser } from '../modules/users';
import { canBeReferred, registerReferral } from '../modules/referral';
import { checkSubscription, type SubscriptionResult } from '../modules/subscription';
import { getSetting } from '../modules/settings';
import { createSession, getSession, setSessionMessage, openSessionForChat, cancelWaitingForChat } from '../modules/sessions';
import { setChatNotifier, esc } from '../modules/gameResults';
import { top, groupAllTime, globalRank } from '../modules/leaderboard';
import { validatePreCheckout, fulfillPayment, refundFailedPayment, RefundNeededError, sendStarsInvoice } from '../modules/payments';
import { RoundEngine, UserError } from './rounds/engine';
import { telegramTransport } from './rounds/telegram';
import { CHAT_GAMES, type ChatGame } from './games';
import { quizGame } from './games/quiz';
import { QuizVote } from './games/quizVote';
import { rewardChatGame } from './games/rewards';
import { SozTop } from './games/soztop';
import { Zanjir } from './games/zanjir';
import { isKnownWord, isProperName, recordMiss, soztopPool, starterWord } from '../modules/wordbank';
import { rewardPlayer } from '../modules/gameResults';
import { HELP_TEXT, START_TEXT, BOT_COMMANDS } from './texts';
import { registerAdmin } from './admin';
import { attemptSeed, listForUser, startAttempt, TournamentError } from '../modules/tournaments';
import { seeded } from '../content/random';

/** So'z o'yinlarida bitta o'yindan bir kishiga eng ko'p ball */
const WORD_GAME_MAX_POINTS = 40;
const fmtTime = (d: Date) => new Date(d).toLocaleString('uz', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const isGroup = (ctx: Context) => ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
const link = (p: Parameters<typeof miniAppLink>[2]) => miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, p);

function subscriptionKeyboard(res: SubscriptionResult) {
  const kb = new InlineKeyboard();
  for (const ch of res.missing) if (ch.url) kb.url(`➕ ${ch.title}`, ch.url).row();
  return kb.text('✅ Obunani tekshirish', 'sub:check');
}

/** O'yin boshlashdan oldin majburiy obunani tekshirish. false = to'xtatish. */
async function gate(ctx: Context): Promise<boolean> {
  if (!ctx.from) return false;
  if (isGroup(ctx) && !(await getSetting('subscription')).checkInGroups) return true;
  const res = await checkSubscription(ctx.api, ctx.from.id, { isTgPremium: ctx.from.is_premium });
  if (res.ok) return true;
  await ctx.reply(
    `📢 ${esc(ctx.from.first_name)}, o'yinni boshlash uchun quyidagi kanal(lar)ga obuna bo'ling va "Obunani tekshirish"ni bosing:`,
    { parse_mode: 'HTML', reply_markup: subscriptionKeyboard(res) },
  );
  return false;
}

/** Guruh id ↔ start parametri: -100123 ↔ m100123 (Telegram start faqat [A-Za-z0-9_-]) */
const groupParam = (chatId: number) => `gp_${String(chatId).replace('-', 'm')}`;
const parseGroupParam = (p: string) => (/^gp_m?\d{5,20}$/.test(p) ? Number(p.slice(3).replace('m', '-')) : null);

/** Obunasi tugagan guruhda o'yin boshlanmaydi; ogohlantirish guruhga daqiqada bir martadan ko'p chiqmaydi */
const paywallNoticeAt = new Map<number, number>();
async function groupGate(ctx: Context): Promise<boolean> {
  if (!isGroup(ctx) || !ctx.chat) return true;
  const a = await groupAccess(ctx.chat.id).catch(() => null);
  if (!a || a.ok) return true;
  const last = paywallNoticeAt.get(ctx.chat.id) ?? 0;
  if (Date.now() - last > 60_000) {
    paywallNoticeAt.set(ctx.chat.id, Date.now());
    await ctx.reply(
      `🔒 <b>Bepul sinov muddati tugadi — bot bu guruhda to'xtatildi</b>\n\nBot ishlashi uchun guruh egasi ikki usuldan birini tanlaydi:\n⭐ <b>${a.price} Stars / oy</b> — har oy avtomatik\n🪙 <b>${a.dailyCoins} tanga / kun</b> — har kuni 00:00 da yechiladi\n\nPastdagi tugmani bosing 👇`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().url('🤖 Botni yoqish', `https://t.me/${env.BOT_USERNAME}?start=${groupParam(ctx.chat.id)}`) },
    ).catch(() => {});
  }
  return false;
}

const knownGroups = new Set<number>();
async function trackGroup(ctx: Context) {
  if (!isGroup(ctx) || !ctx.chat || knownGroups.has(ctx.chat.id)) return;
  knownGroups.add(ctx.chat.id);
  const title = ('title' in ctx.chat && ctx.chat.title) || 'Guruh';
  const username = 'username' in ctx.chat ? ctx.chat.username ?? null : null;
  await db.insert(schema.groups).values({ id: ctx.chat.id, title, username })
    .onConflictDoUpdate({ target: schema.groups.id, set: { title, username, isActive: true } });
}

export function createBot() {
  const bot = new Bot(env.BOT_TOKEN);
  // Telegram limitiga tushsa (429) yoki tarmoq uzilsa — kutib qayta yuboradi
  bot.api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 15 }));
  // Ko'p guruhlar parallel ishlanadi, bitta chat ichidagi xabarlar esa navbat bilan (o'yin holati buzilmasligi uchun)
  bot.use(sequentialize((ctx: Context) => ctx.chat?.id.toString() ?? ctx.from?.id.toString()));

  setChatNotifier(async (chatId, text, replyTo) => {
    if (await isGroupBlocked(chatId)) return;
    await bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}) });
  });

  const transport = telegramTransport(bot.api);
  const engine = new RoundEngine({ transport, onFinish: rewardChatGame });
  // So'z top va So'z zanjiri: guruhdagi navbatli o'yinlar (raundli dvigateldan tashqari)
  const wordGameFinish = (slug: string) => async (chatId: number, scores: { userId: number; points: number }[], startedAt: number) => {
    const groupId = chatId < 0 ? chatId : null;
    // Ikki akkaunt bilan kelishib ball yig'ishga qarshi: 3 kishidan kam guruhda ball berilmaydi
    const members = groupId ? await bot.api.getChatMemberCount(groupId).catch(() => 99) : 0;
    if (members < 3) return;
    if (groupId) await db.insert(schema.groups).values({ id: groupId, title: 'Guruh' }).onConflictDoNothing();
    const durationSec = Math.round((Date.now() - startedAt) / 1000);
    for (const s of scores) {
      await rewardPlayer({ userId: s.userId, points: Math.min(s.points, WORD_GAME_MAX_POINTS), gameSlug: slug, groupId, reason: 'normal', durationSec, refId: `${slug}:${chatId}:${startedAt}` })
        .catch((e) => console.error(`[${slug}]`, e));
    }
  };
  const sozTop = new SozTop({
    transport, pool: soztopPool, roundMs: async () => (await getSetting('timing')).soztopSec * 1000, onFinish: wordGameFinish('soztop'),
  });
  const zanjir = new Zanjir({
    transport, isKnownWord, isProperName, starterWord: () => starterWord(),
    onUnknownWord: (chatId, word) => void recordMiss(word, chatId).catch((e) => console.error('[zanjir miss]', e)),
    timing: async () => { const t = await getSetting('timing'); return { turnMs: t.zanjirTurnSec * 1000, joinMs: t.zanjirJoinSec * 1000 }; },
    onFinish: wordGameFinish('zanjir'),
  });
  const quizVote = new QuizVote({
    transport,
    onChosen: (chatId, arg) => launch(chatId, quizGame, arg).catch(async (e) => {
      await bot.api.sendMessage(chatId, e instanceof UserError ? e.message : "O'yinni boshlab bo'lmadi, qayta urinib ko'ring.").catch(() => {});
    }),
  });

  /**
   * Bitta chatda bir vaqtda faqat bitta o'yin: raundli o'yin, mavzu ovozi yoki Mini App dueli.
   * `starting` — tekshiruv va boshlanish orasida ikkinchi buyruq o'tib ketmasligi uchun.
   */
  const starting = new Set<number>();
  /** Band bo'lmasa `run` ni bajaradi va null qaytaradi; band bo'lsa — sababini */
  const exclusive = async (chatId: number, run: () => Promise<void>): Promise<string | null> => {
    if (engine.isBusy(chatId) || starting.has(chatId)) return "⏳ Bu chatda o'yin ketmoqda. Tugashini kuting (adminlar: /stop).";
    if (quizVote.isOpen(chatId)) return '⏳ Hozir viktorina mavzusiga ovoz berilmoqda — tugmalardan birini bosing.';
    if (sozTop.isOpen(chatId) || zanjir.isOpen(chatId)) return `⏳ Bu chatda ${sozTop.isOpen(chatId) ? "So'z top" : "So'z zanjiri"} ketmoqda. Tugashini kuting (adminlar: /stop).`;
    starting.add(chatId);
    try {
      const s = await openSessionForChat(chatId).catch(() => null);
      if (s) return `⏳ Bu guruhda ${getGame(s.gameSlug)?.title ?? ''} dueli ${s.status === 'waiting' ? 'raqib kutmoqda' : 'ketmoqda'}. Tugashini kuting (adminlar: /stop).`;
      await run();
      return null;
    } finally {
      starting.delete(chatId);
    }
  };
  const launch = async (chatId: number, game: ChatGame, arg: string) => {
    const [spec, t] = await Promise.all([game.build({ chatId, arg }), getSetting('timing')]);
    // Vaqtlar admin paneldan: javob vaqti o'yin bo'yicha, tanaffus umumiy
    const answerMs = (t.answerSec[game.slug] ?? spec.roundMs / 1000) * 1000;
    await engine.start(chatId, { ...spec, roundMs: answerMs, pauseMs: t.pauseSec * 1000, rounds: spec.rounds.map(({ ms: _ms, ...r }) => r) });
  };

  /** Guruhdagi ketayotgan o'yin, ovoz berish va kutilayotgan duelni to'xtatadi. true — nimadir to'xtadi */
  const stopAll = async (chatId: number) => {
    const stopped = engine.stop(chatId) || quizVote.cancel(chatId) || (await sozTop.stop(chatId)) || (await zanjir.stop(chatId));
    const duels = chatId < 0 ? await cancelWaitingForChat(chatId) : 0;
    return !!stopped || duels > 0;
  };
  setGroupBlockedHandler(stopAll);

  // Admin bloklagan guruh: bot hech narsaga javob bermaydi. Faqat guruh holati (chiqarildi, supergroup'ga aylandi) kuzatiladi.
  bot.use(async (ctx, next) => {
    if (!isGroup(ctx) || !ctx.chat || !(await isGroupBlocked(ctx.chat.id))) return next();
    if (ctx.message?.migrate_to_chat_id || ctx.message?.migrate_from_chat_id) return next();
    if (ctx.myChatMember) {
      const st = ctx.myChatMember.new_chat_member.status;
      await db.update(schema.groups).set({ isActive: st !== 'left' && st !== 'kicked' }).where(eq(schema.groups.id, ctx.chat.id));
    }
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: "🚫 Bot bu guruhda ishlamaydi" }).catch(() => {});
  });

  bot.use(async (ctx, next) => {
    if (ctx.from && !ctx.from.is_bot) {
      const res = await upsertUser(ctx.from).catch(() => null);
      // Bloklangan foydalanuvchi: bot uni e'tiborsiz qoldiradi (adminlar bundan mustasno)
      if (res?.user.isBanned && !isAdmin(ctx.from.id)) {
        if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: '🚫 Siz bloklangansiz', show_alert: true }).catch(() => {});
        return;
      }
    }
    await trackGroup(ctx).catch(() => {});
    await next();
  });

  // ───────── /start (shaxsiy chat) ─────────
  bot.command('start', async (ctx) => {
    if (!ctx.from) return;
    const { user: startUser } = await upsertUser(ctx.from);
    const gp = parseGroupParam(ctx.match);
    if (gp !== null && ctx.chat.type === 'private') return payForGroup(ctx, gp);
    if (ctx.match === 'lic' && ctx.chat.type === 'private') return licenseMenu(ctx);
    // startgroup=lic_<id>: bot litsenziya tugmasi orqali guruhga qo'shildi
    const licM = /^lic_(\d+)$/.exec(ctx.match);
    if (licM && isGroup(ctx)) return bindHere(ctx, Number(licM[1]));
    const sp = parseStartParam(ctx.match);
    // global middleware foydalanuvchini allaqachon yaratgan bo'ladi — "yangimi" emas, "hali o'ynamaganmi" tekshiriladi
    if (sp.kind === 'referral' && canBeReferred(startUser)) await registerReferral(sp.referrerId, ctx.from.id);
    if (!(await gate(ctx))) return;
    if (sp.kind === 'tournament' && ctx.chat.type === 'private') return playTournament(ctx, sp.id);
    if (sp.kind === 'session' && ctx.chat.type === 'private') {
      const s = await getSession(sp.sessionId).catch(() => null);
      if (!s) return void ctx.reply("Bu o'yin topilmadi yoki tugagan.");
      const def = getGame(s.gameSlug);
      return void ctx.reply(`${def?.emoji ?? '🎮'} <b>${esc(def?.title ?? "O'yin")}</b> — ${s.status === 'waiting' ? "qo'shilish uchun" : 'kuzatish uchun'} tugmani bosing:`, {
        parse_mode: 'HTML', reply_markup: new InlineKeyboard().webApp(s.status === 'waiting' ? "▶️ Qo'shilish" : '👀 Kuzatish', sessionWebApp(sp.sessionId)),
      });
    }
    const kb = new InlineKeyboard();
    if (ctx.chat.type === 'private') kb.webApp('🎮 O\'ynash', env.WEBAPP_URL);
    else kb.url('🎮 O\'ynash', link({ kind: 'none' }));
    kb.row().url('➕ Guruhga qo\'shish', `https://t.me/${env.BOT_USERNAME}?startgroup=play`);
    if (ctx.chat.type === 'private' && (await getSetting('groupAccess')).enabled) kb.row().text('🤖 Botni o\'z guruhimda ishlatish', 'gl:menu');
    kb.row().url('💬 Yordam', SUPPORT_URL);
    await ctx.reply(START_TEXT(esc(ctx.from.first_name)), { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.command('help', (ctx) => ctx.reply(HELP_TEXT, { parse_mode: 'HTML' }));

  // ───────── Qo'llab-quvvatlash ─────────
  bot.command(['yordam', 'support'], (ctx) => ctx.reply(
    `💬 <b>Qo'llab-quvvatlash</b>\n\nSavol, taklif, xato yoki to'lov bo'yicha muammo bo'lsa — @${SUPPORT_USERNAME} ga yozing.\nXabaringizga iloji boricha skrinshot va guruh nomini qo'shing.`,
    { parse_mode: 'HTML', reply_markup: new InlineKeyboard().url("💬 Supportga yozish", SUPPORT_URL) },
  ));

  // ───────── Botni o'z guruhida ishlatish (litsenziya) ─────────
  const announceBound = async (ctx: Context, licId: number) => {
    const l = (await myLicenses(ctx.from!.id)).find((x) => x.id === licId);
    const next = l?.nextPayment ? `Keyingi to'lov: ${fmtDateTime(l.nextPayment)}` : l?.until ? `${fmtDateTime(l.until)} gacha faol` : '';
    await ctx.reply(`✅ Bot shu guruhda faollashtirildi (${esc(ctx.from!.first_name)}).\n${next}\nIltimos, botni guruhda <b>admin</b> qiling — so'z o'yinlari javoblarni o'qishi uchun kerak.`, { parse_mode: 'HTML' }).catch(() => {});
    await ctx.api.sendMessage(ctx.from!.id, `✅ «${esc('title' in ctx.chat! ? ctx.chat.title ?? '' : '')}» guruhiga ulandi. ${next}`, { parse_mode: 'HTML' }).catch(() => {});
  };
  const bindHere = async (ctx: Context, licId: number) => {
    if (!ctx.from || !ctx.chat) return;
    const b = await bindLicense(ctx.from.id, ctx.chat.id, licId).catch(() => null);
    if (b) return announceBound(ctx, b.id);
    const a = await groupAccess(ctx.chat.id);
    if (a.ok && a.kind === 'paid') return; // allaqachon faol
    await ctx.reply("Litsenziyani ulab bo'lmadi: u faol emas yoki boshqa guruhga ulangan. Botning shaxsiy chatida /guruhim ni oching.").catch(() => {});
  };

  const ADMIN_RIGHTS = 'delete_messages+pin_messages+invite_users';
  const addToGroupUrl = (licId?: number) => `https://t.me/${env.BOT_USERNAME}?startgroup=${licId ? `lic_${licId}` : 'play'}&admin=${ADMIN_RIGHTS}`;
  const licLine = (l: LicenseView) => {
    const where = l.group ? `«${esc(l.group.title)}»` : '<i>guruhga ulanmagan</i>';
    const plan = l.plan === 'stars' ? '⭐ Stars (oylik)' : '🪙 Tanga (kunlik)';
    if (!l.active) return `🔴 ${where} — ${plan}, to'xtatilgan`;
    const next = l.nextPayment ? `keyingi to'lov: <b>${fmtDateTime(l.nextPayment)}</b>` : `${fmtDateTime(l.until!)} gacha (keyin to'xtaydi)`;
    return `🟢 ${where} — ${plan}, ${next}`;
  };
  /** Shaxsiy chat: narxlar, litsenziyalarim, to'lash va guruhga qo'shish tugmalari. groupId — aniq guruh uchun (guruhdagi tugmadan) */
  const licenseMenu = async (ctx: Context, groupId?: number, edit = false) => {
    if (!ctx.from) return;
    const a = await groupAccess(groupId ?? 0);
    if (a.kind === 'blocked') return void ctx.reply(`🚫 Bu guruhda bot administrator tomonidan bloklangan. Savol bo'lsa: @${SUPPORT_USERNAME}`);
    const [lics, me] = await Promise.all([myLicenses(ctx.from.id), getUser(ctx.from.id)]);
    const g = groupId ? await db.query.groups.findFirst({ where: eq(schema.groups.id, groupId) }) : null;
    const lines = [
      `🤖 <b>Botni o'z guruhingizda ishlatish</b>`,
      a.kind === 'off' ? "\nHozir bot barcha guruhlarda bepul ishlaydi — to'lov shart emas. Botni guruhingizga qo'shing 👇" : '',
      g ? `\nGuruh: <b>${esc(g.title)}</b>` : '',
      a.kind !== 'off' ? `\n🎁 Botni guruhingizga qo'shsangiz <b>${(await getSetting('groupAccess')).trialDays} kun bepul</b> sinab ko'rasiz. Keyin bot ishlashi uchun quyidagi ikki usuldan birida to'laysiz:` : '',
      `Narx: <b>${a.price} ⭐ / oy</b> (har oy avtomatik yangilanadi) yoki <b>${a.dailyCoins} tanga / kun</b> (har kuni 00:00 da hisobingizdan yechiladi; tanga yetmasa bot guruhda to'xtaydi).`,
      `Sizning balansingiz: <b>${me?.coins ?? 0}</b> tanga.`,
      `\n<b>Qanday ishlaydi:</b>\n1) «Guruhga qo'shish» tugmasi bilan botni guruhingizga qo'shing va <b>admin</b> qiling\n2) Sinov muddatida o'yinlar bepul\n3) Sinov tugagach shu yerda to'lov turini tanlang: Stars yoki tanga`,
      lics.length ? `\n<b>Litsenziyalarim:</b>\n${lics.map(licLine).join('\n')}` : '',
    ].filter(Boolean);
    const gp = groupId ? `:${groupId}` : '';
    const kb = new InlineKeyboard();
    if (a.kind !== 'off') kb.text(`⭐ ${a.price} Stars / oy`, `gl:s${gp}`).text(`🪙 ${a.dailyCoins} tanga / kun`, `gl:c${gp}`).row();
    for (const l of lics) {
      if (l.active && !l.group) kb.url(`➕ Guruhga qo'shish (#${l.id})`, addToGroupUrl(l.id)).row();
      if (l.plan === 'coins' && l.active) kb.text(l.autoRenew ? `⏹ Kunlik to'lovni to'xtatish (#${l.id})` : `▶️ Kunlik to'lovni yoqish (#${l.id})`, `gl:${l.autoRenew ? 'off' : 'on'}:${l.id}`).row();
      if (l.plan === 'coins' && !l.active) kb.text(`▶️ Qayta yoqish (#${l.id}, ${a.dailyCoins} tanga)`, `gl:re:${l.id}`).row();
    }
    if (a.kind === 'off' || !lics.length) kb.url("➕ Botni guruhga qo'shish", addToGroupUrl()).row();
    const opts = { parse_mode: 'HTML' as const, reply_markup: kb, link_preview_options: { is_disabled: true } };
    if (edit) await ctx.editMessageText(lines.join('\n'), opts).catch(() => ctx.reply(lines.join('\n'), opts));
    else await ctx.reply(lines.join('\n'), opts);
  };
  const licErr = async (ctx: Context, e: unknown) => {
    if (e instanceof LicenseError) return void (await ctx.answerCallbackQuery({ text: e.message, show_alert: true }));
    throw e;
  };
  bot.callbackQuery(/^gl:s(?::(-?\d+))?$/, async (ctx) => {
    const gid = ctx.match[1] ? Number(ctx.match[1]) : undefined;
    try {
      const link = await createLicenseInvoiceLink(ctx.api, ctx.from.id, { groupId: gid });
      await ctx.answerCallbackQuery();
      await ctx.reply("⭐ Oylik obuna: to'lov tugmasini bosing. To'lovdan keyin botni guruhingizga qo'shish tugmasi chiqadi.", { reply_markup: new InlineKeyboard().url("⭐ To'lash", link) });
    } catch (e) { await licErr(ctx, e); }
  });
  const coinsActivated = async (ctx: Context, licId: number) => {
    const l = (await myLicenses(ctx.from!.id)).find((x) => x.id === licId);
    const next = l?.nextPayment ? fmtDateTime(l.nextPayment) : '';
    const kb = new InlineKeyboard();
    if (l && !l.group) kb.url("➕ Botni guruhga qo'shish", addToGroupUrl(l.id));
    await ctx.reply(
      l?.group
        ? `✅ «${esc(l.group.title)}» guruhida bot faollashdi.\nKeyingi to'lov: <b>${next}</b> (har kuni 00:00 da tanga yechiladi).`
        : `✅ To'landi! Endi botni guruhingizga qo'shing va <b>admin</b> qiling 👇\nKeyingi to'lov: <b>${next}</b> (har kuni 00:00 da tanga yechiladi).`,
      { parse_mode: 'HTML', reply_markup: kb },
    );
  };
  bot.callbackQuery(/^gl:c(?::(-?\d+))?$/, async (ctx) => {
    const gid = ctx.match[1] ? Number(ctx.match[1]) : undefined;
    try {
      const l = await activateCoinsPlan(ctx.from.id, { groupId: gid });
      await ctx.answerCallbackQuery({ text: '✅ Faollashtirildi' });
      await coinsActivated(ctx, l.id);
    } catch (e) { await licErr(ctx, e); }
  });
  bot.callbackQuery(/^gl:re:(\d+)$/, async (ctx) => {
    try {
      const l = await activateCoinsPlan(ctx.from.id, { licenseId: Number(ctx.match[1]) });
      await ctx.answerCallbackQuery({ text: '✅ Qayta yoqildi' });
      await coinsActivated(ctx, l.id);
    } catch (e) { await licErr(ctx, e); }
  });
  bot.callbackQuery(/^gl:(on|off):(\d+)$/, async (ctx) => {
    try {
      await setAutoRenew(ctx.from.id, Number(ctx.match[2]), ctx.match[1] === 'on');
      await ctx.answerCallbackQuery({ text: ctx.match[1] === 'on' ? "Kunlik to'lov yoqildi" : "Kunlik to'lov to'xtatildi — bugun oxirigacha ishlaydi" });
      await licenseMenu(ctx, undefined, true);
    } catch (e) { await licErr(ctx, e); }
  });
  bot.callbackQuery('gl:menu', async (ctx) => { await ctx.answerCallbackQuery(); await licenseMenu(ctx); });
  bot.command('guruhim', async (ctx) => {
    if (isGroup(ctx)) return void ctx.reply("Bu sozlamalar shaxsiy chatda 👇", { reply_markup: new InlineKeyboard().url('🤖 Ochish', `https://t.me/${env.BOT_USERNAME}?start=lic`) });
    await licenseMenu(ctx);
  });
  const payForGroup = (ctx: Context, chatId: number) => licenseMenu(ctx, chatId);

  bot.command('guruh', async (ctx) => {
    if (!isGroup(ctx) || !ctx.chat) return void ctx.reply("Bu buyruq guruhda ishlaydi: guruhda /guruh yozing.");
    const a = await groupAccess(ctx.chat.id);
    const text = a.kind === 'off' ? "✅ Bu guruhda o'yinlar bepul."
      : a.kind === 'free' ? '✅ Bu guruh bepul (hamkor guruh).'
      : a.kind === 'trial' ? `🎁 Sinov muddati: ${fmtDate(a.until!)} gacha. Keyin oyiga ${a.price} ⭐ yoki kuniga ${a.dailyCoins} tanga.`
      : a.kind === 'paid' ? (a.plan === 'coins' ? `✅ Bot faol (kunlik tanga to'lovi). Keyingi to'lov: ${fmtDateTime(a.until!)}.` : `✅ Bot faol: ${fmtDate(a.until!)} gacha.`)
      : `🔒 Bot faol emas. Oyiga ${a.price} ⭐ yoki kuniga ${a.dailyCoins} tanga.`;
    await ctx.reply(text, a.kind === 'off' || a.kind === 'free' ? {} : {
      reply_markup: new InlineKeyboard().url('🤖 Boshqarish / to\'lash', `https://t.me/${env.BOT_USERNAME}?start=${groupParam(ctx.chat.id)}`),
    });
  });
  /** Bot admini: guruhga bepul kirish berish (/tekin) yoki olib qo'yish (/tekin off) */
  bot.command('tekin', async (ctx) => {
    if (!ctx.from || !ctx.chat) return;
    if (!isGroup(ctx)) return void ctx.reply("Bu buyruqni bepul qilmoqchi bo'lgan <b>guruhning o'zida</b> yozing. Yoki Mini App → Admin panel → Guruhlar bo'limidan «Bepul» tugmasini bosing.", { parse_mode: 'HTML' });
    // anonim admin: Telegram foydalanuvchi o'rniga guruhning o'zini (GroupAnonymousBot) yuboradi
    if (ctx.from.id === 1087968824 || ctx.message?.sender_chat) {
      return void ctx.reply("⚠️ Siz guruhda <b>anonim admin</b> sifatida yozyapsiz — bot sizni taniy olmaydi.\nGuruh sozlamalari → Administratorlar → o'zingiz → «Anonim qolish»ni o'chiring va /tekin ni qayta yozing. Yoki Mini App → Admin panel → Guruhlar → «Bepul».", { parse_mode: 'HTML' });
    }
    if (!isAdmin(ctx.from.id)) return void ctx.reply(`Bu buyruq faqat bot egasi uchun. (Sizning ID: <code>${ctx.from.id}</code> — bot egasi bo'lsangiz, shu raqamni Railway'dagi ADMIN_IDS ga yozing.)`, { parse_mode: 'HTML' });
    const off = ctx.match.trim() === 'off';
    await setGroupFree(ctx.chat.id, !off, 'title' in ctx.chat ? ctx.chat.title ?? 'Guruh' : 'Guruh');
    await ctx.reply(off ? "Bepul kirish olib qo'yildi — endi bu guruh ham to'lov rejimida." : "✅ Bu guruh endi <b>cheksiz bepul</b> — to'lov va sinov muddati talab qilinmaydi. Bekor qilish: /tekin off", { parse_mode: 'HTML' });
  });

  bot.callbackQuery('sub:check', async (ctx) => {
    const res = await checkSubscription(ctx.api, ctx.from.id, { force: true, isTgPremium: ctx.from.is_premium });
    if (res.ok) {
      await ctx.answerCallbackQuery({ text: '✅ Rahmat! Endi o\'ynashingiz mumkin.' });
      if (ctx.chat?.type === 'private') await ctx.deleteMessage().catch(() => {});
    } else {
      await ctx.answerCallbackQuery({ text: `❌ Hali obuna bo'lmadingiz: ${res.missing.map((m) => m.title).join(', ')}`, show_alert: true });
    }
  });

  // ───────── Guruh chatidagi raundli o'yinlar (games/*) ─────────
  const startChatGame = async (ctx: Context, game: ChatGame) => {
    if (!ctx.chat || !(await groupGate(ctx)) || !(await gate(ctx))) return;
    const chatId = ctx.chat.id;
    const arg = typeof ctx.match === 'string' ? ctx.match.trim() : '';
    try {
      // /quiz (mavzusiz) → a'zolar mavzuga ovoz beradi; /quiz tarix → darhol boshlanadi
      const busy = game.slug === 'quiz' && !arg
        ? await exclusive(chatId, async () => quizVote.start(chatId, ctx.chat!.type === 'private', (await getSetting('timing')).voteSec * 1000))
        : await exclusive(chatId, () => launch(chatId, game, arg));
      if (busy) await ctx.reply(busy);
    } catch (e) {
      if (e instanceof UserError) return void ctx.reply(e.message);
      throw e;
    }
  };
  for (const game of CHAT_GAMES) {
    const commands = getGame(game.slug)?.commands ?? [];
    if (commands.length) bot.command(commands, (ctx) => startChatGame(ctx, game));
  }

  bot.command('stop', async (ctx) => {
    if (!ctx.chat || !ctx.from) return;
    if (isGroup(ctx)) {
      const m = await ctx.getChatMember(ctx.from.id);
      if (!['creator', 'administrator'].includes(m.status) && !isAdmin(ctx.from.id)) return void ctx.reply('Faqat guruh adminlari to\'xtata oladi.');
    }
    await ctx.reply((await stopAll(ctx.chat.id)) ? "⏹ O'yin to'xtatildi." : "Faol o'yin yo'q.");
  });

  bot.callbackQuery(/^q:/, async (ctx) => {
    if (!ctx.chat || ctx.callbackQuery.data === 'q:x') return ctx.answerCallbackQuery({ text: '⌛ Bu savol yakunlangan' });
    if ((await getSetting('subscription')).checkInGroups) {
      const res = await checkSubscription(ctx.api, ctx.from.id, { isTgPremium: ctx.from.is_premium });
      if (!res.ok) return ctx.answerCallbackQuery({ text: `Avval obuna bo'ling: ${res.missing.map((m) => m.title).join(', ')}. Botga /start yozing.`, show_alert: true });
    }
    const text = engine.answerChoice(ctx.chat.id, ctx.from, ctx.callbackQuery.data);
    await ctx.answerCallbackQuery(text ? { text } : undefined);
  });

  bot.callbackQuery(/^qv:/, async (ctx) => {
    if (!ctx.chat) return ctx.answerCallbackQuery();
    const text = await quizVote.vote(ctx.chat.id, ctx.from, ctx.callbackQuery.data).catch(() => "Xatolik, qayta urinib ko'ring");
    await ctx.answerCallbackQuery({ text });
  });

  // ───────── Turnirlar ─────────
  /** Turnir o'yini botning shaxsiy chatida: hamma uchun bir xil savollar (seed), bitta urinish */
  const playTournament = async (ctx: Context, tid: number) => {
    const chatId = ctx.chat!.id;
    try {
      if (engine.isBusy(chatId) || quizVote.isOpen(chatId)) return void ctx.reply("⏳ Avval joriy o'yinni tugating (/stop).");
      const t = await startAttempt(tid, ctx.from!.id);
      const game = CHAT_GAMES.find((g) => g.slug === t.gameSlug);
      if (!game) return void ctx.reply("Bu turnir o'yini topilmadi.");
      const [spec, tm] = await Promise.all([game.build({ chatId, arg: '', rnd: seeded(attemptSeed(t.seed, t.attempt)) }), getSetting('timing')]);
      const left = t.allowed - t.attempt;
      await ctx.reply(`🏆 <b>${esc(t.title)}</b>\n${t.attempt}-urinish${t.maxAttempts > 1 ? ` (jami ${t.maxAttempts} tagacha)` : ''} — eng yaxshi natijangiz jadvalga yoziladi.` +
        (left > 0 ? `\nYana ${left} ta urinishingiz bor.` : t.entryFeeStars > 0 && t.allowed < t.maxAttempts ? `\nYana urinish kerak bo'lsa — ${t.entryFeeStars} ⭐.` : ''), { parse_mode: 'HTML' });
      await engine.start(chatId, {
        ...spec, tournamentId: t.id, pauseMs: tm.pauseSec * 1000,
        roundMs: (tm.answerSec[game.slug] ?? 3) * 1000, rounds: spec.rounds.map(({ ms: _ms, ...r }) => r),
      });
    } catch (e) {
      if (e instanceof TournamentError || e instanceof UserError) return void ctx.reply(e.message);
      throw e;
    }
  };
  bot.command('turnir', async (ctx) => {
    if (!ctx.from) return;
    const ts = (await listForUser(ctx.from.id)).filter((t) => t.phase === 'running' || t.phase === 'upcoming');
    if (!ts.length) return void ctx.reply("Hozir faol turnir yo'q. Yangilari e'lon qilinadi!");
    const kb = new InlineKeyboard();
    const lines = ts.map((t) => {
      kb.url(`${t.emoji} ${t.title}`, link({ kind: 'tournament', id: t.id })).row();
      const fee = t.entryFeeStars ? `${t.entryFeeStars} ⭐` : 'bepul';
      const when = t.phase === 'running' ? `tugaydi: ${fmtTime(t.endsAt)}` : `boshlanadi: ${fmtTime(t.startsAt)}`;
      return `${t.emoji} <b>${esc(t.title)}</b> — ${t.gameTitle}\n   Kirish: ${fee} · ${t.players} qatnashchi · ${when}`;
    });
    await ctx.reply(`🏆 <b>Turnirlar</b>\n\n${lines.join('\n\n')}\n\nQo'shilish va jadval — Mini App'da:`, { parse_mode: 'HTML', reply_markup: kb });
  });

  // ───────── Mini App o'yinlari (guruhdan chaqiruv) ─────────
  const startMiniAppGame = async (ctx: Context, slug: string) => {
    if (!ctx.chat || !ctx.from) return;
    if (!(await groupGate(ctx)) || !(await gate(ctx))) return;
    const def = getGame(slug)!;
    const from = ctx.from;
    const invite = async () => {
      const sessionId = await createSession({ gameSlug: slug, creatorId: from.id, chatId: isGroup(ctx) ? ctx.chat!.id : null });
      const url = link({ kind: 'session', sessionId });
      // Guruhlarda web_app tugmasi ishlamaydi -> Mini App direct link (t.me/<bot>/<app>?startapp=s_<id>)
      // 1-tugma: Mini App darhol shu o'yin bilan ochiladi; 2-tugma: bot shaxsiy chatga Mini App tugmasini yuboradi
      const kb = new InlineKeyboard().url(`${def.emoji} Qo'shilish`, url).url('🤖 Bot orqali', `https://t.me/${env.BOT_USERNAME}?start=${encodeStartParam({ kind: 'session', sessionId })}`);
      const msg = await ctx.reply(
        `${def.emoji} <b>${esc(from.first_name)}</b> ${def.title} o'ynashga chaqirmoqda!\n` +
        `Birinchi qo'shilgan raqib bo'ladi, qolganlar kuzatishi mumkin 👀\nSessiya: <code>${sessionId}</code>`,
        { parse_mode: 'HTML', reply_markup: kb },
      );
      await setSessionMessage(sessionId, msg.message_id);
      // yaratuvchiga ham botdan Mini App tugmasi (botga yozmagan bo'lsa jim o'tadi)
      await notifyPlayerJoined(ctx.api, { sessionId, gameSlug: slug, userId: from.id });
    };
    if (!isGroup(ctx)) return invite();
    const busy = await exclusive(ctx.chat.id, invite);
    if (busy) await ctx.reply(busy);
  };
  bot.command('shaxmat', (ctx) => startMiniAppGame(ctx, 'shaxmat'));
  bot.command('shashka', (ctx) => startMiniAppGame(ctx, 'shashka'));
  bot.command('billiard', (ctx) => startMiniAppGame(ctx, 'billiard'));

  // ───────── So'z top / So'z zanjiri (faqat guruhda) ─────────
  const startWordGame = async (ctx: Context, which: 'soztop' | 'zanjir') => {
    if (!ctx.chat || !ctx.from) return;
    const title = which === 'soztop' ? "🎤 So'z top" : "🔗 So'z zanjiri";
    if (!isGroup(ctx)) return void ctx.reply(`${title} guruhda o'ynaladi: botni guruhga qo'shing va u yerda /${which} yozing.`, {
      reply_markup: new InlineKeyboard().url("➕ Guruhga qo'shish", `https://t.me/${env.BOT_USERNAME}?startgroup=play`),
    });
    if (!(await groupGate(ctx)) || !(await gate(ctx))) return;
    const from = ctx.from;
    const busy = await exclusive(ctx.chat.id, () => (which === 'soztop' ? sozTop.start(ctx.chat!.id, from) : zanjir.start(ctx.chat!.id, from)));
    if (busy) await ctx.reply(busy);
  };
  bot.command(['soztop', 'krokodil'], (ctx) => startWordGame(ctx, 'soztop'));
  bot.command('zanjir', (ctx) => startWordGame(ctx, 'zanjir'));
  bot.callbackQuery(/^(st|zj):/, async (ctx) => {
    if (!ctx.chat) return ctx.answerCallbackQuery();
    const g = ctx.callbackQuery.data.startsWith('st:') ? sozTop : zanjir;
    const r = await g.button(ctx.chat.id, ctx.from, ctx.callbackQuery.data);
    await ctx.answerCallbackQuery({ text: r.text, show_alert: r.alert });
  });
  bot.command('xo', (ctx) => startMiniAppGame(ctx, 'xo'));

  bot.command('bolta', (ctx) => ctx.reply("🪓 <b>Bolta</b> — chinorni kesing, shoxlardan va chaqmoqdan qoching! Eng yaxshi natija reytingga yoziladi.", {
    parse_mode: 'HTML', reply_markup: new InlineKeyboard().url("🪓 O'ynash", link({ kind: 'game', slug: 'bolta' })),
  }));

  bot.command('kunlik', (ctx) => ctx.reply('📅 Bugungi 5 harfli so\'z sizni kutmoqda!', {
    reply_markup: new InlineKeyboard().url('🔤 Kunlik so\'zni ochish', link({ kind: 'daily' })),
  }));

  // ───────── Reytinglar ─────────
  const medal = (rank: number) => ['🥇', '🥈', '🥉'][rank - 1] ?? `${rank}.`;
  bot.command('reyting', async (ctx) => {
    if (!ctx.chat || !ctx.from) return;
    if (isGroup(ctx)) {
      // Guruh reytingi: shu guruhda o'ynalgan barcha o'yinlardan to'plangan ballar (barcha vaqt) + haftaning yetakchilari
      const [all, week] = await Promise.all([groupAllTime(ctx.chat.id, 15), top({ scope: 'group', groupId: ctx.chat.id, limit: 3 })]);
      if (!all.length) return void ctx.reply("Bu guruhda hali ball yo'q. /quiz, /bayroq yoki /matematika bilan boshlang!");
      const title = 'title' in ctx.chat ? ctx.chat.title ?? 'Guruh' : 'Guruh';
      await ctx.reply(
        `🏆 <b>${esc(title)} — guruh reytingi</b>\n<i>Shu guruhda o'ynalgan barcha o'yinlar bo'yicha</i>\n\n` +
        all.map((r) => `${medal(r.rank)} ${esc(r.name)}${r.badge ? ` ${r.badge}` : ''} — <b>${r.score}</b> ball · ${r.games} o'yin`).join('\n') +
        (week.length ? `\n\n📅 <b>Shu hafta:</b> ${week.map((r) => `${esc(r.name)} (${r.score})`).join(', ')}` : '') +
        `\n\n🌍 Umumiy reyting — botning shaxsiy chatida /reyting`,
        { parse_mode: 'HTML' },
      );
      return;
    }
    // Shaxsiy chat: barcha guruhlar va o'yinlar bo'yicha umumiy (barcha vaqt) reyting
    const [rows, me] = await Promise.all([top({ scope: 'global', limit: 15 }), globalRank(ctx.from.id)]);
    if (!rows.length) return void ctx.reply("Hali hech kim ball to'plamagan. Botni guruhga qo'shib /quiz o'ynang!");
    await ctx.reply(
      `🌍 <b>Umumiy reyting (barcha vaqt)</b>\n<i>Barcha guruhlar va o'yinlar bo'yicha</i>\n\n` +
      rows.map((r) => `${medal(r.rank)} ${esc(r.name)}${r.badge ? ` ${r.badge}` : ''} — <b>${r.score}</b>`).join('\n') +
      `\n\n${me ? `Siz: <b>${me.rank}</b>-o'rin, ${me.score} ball` : "Siz hali ball to'plamadingiz."}`,
      { parse_mode: 'HTML' },
    );
  });
  bot.command('liga', async (ctx) => {
    const rows = await top({ scope: 'group_league', limit: 10 });
    if (!rows.length) return void ctx.reply('Guruhlar ligasi bu hafta hali bo\'sh.');
    await ctx.reply(`🏆 <b>Guruhlar ligasi (haftalik)</b>\n\n${rows.map((r) => `${r.rank}. ${esc(r.name)} — ${r.score}`).join('\n')}`, { parse_mode: 'HTML' });
  });

  // ───────── Telegram Stars ─────────
  bot.command('premium', async (ctx) => {
    if (ctx.chat?.type !== 'private' || !ctx.from) return void ctx.reply('Premium xaridi bot bilan shaxsiy chatda: /premium');
    await sendStarsInvoice(ctx.api, ctx.chat.id, ctx.from.id, 'premium_month');
  });
  bot.command('tanga', async (ctx) => {
    if (ctx.chat?.type !== 'private' || !ctx.from) return;
    await sendStarsInvoice(ctx.api, ctx.chat.id, ctx.from.id, 'coins_500');
  });
  bot.on('pre_checkout_query', async (ctx) => {
    const q = ctx.preCheckoutQuery;
    const err = await validatePreCheckout(q.invoice_payload, q.total_amount, q.currency, q.from.id).catch(() => 'Ichki xato');
    await ctx.answerPreCheckoutQuery(!err, err ? { error_message: err } : undefined);
  });
  bot.on('message:successful_payment', async (ctx) => {
    const sp = ctx.message.successful_payment;
    let res: Awaited<ReturnType<typeof fulfillPayment>>;
    try {
      res = await fulfillPayment(ctx.from.id, sp);
    } catch (e) {
      // mahsulot berilmadi — foydalanuvchi pulsiz qolmasin: Stars darhol qaytariladi
      console.error('[payment] fulfill failed, refunding', sp.telegram_payment_charge_id, (e as Error).message);
      try {
        await refundFailedPayment(ctx.api, ctx.from.id, sp);
        const why = e instanceof RefundNeededError ? ` (${e.message})` : '';
        await ctx.reply(`⚠️ To'lovni qayta ishlab bo'lmadi${why}. ${sp.total_amount} ⭐ hisobingizga qaytarildi.`);
      } catch (re) {
        console.error('[payment] refund failed', sp.telegram_payment_charge_id, (re as Error).message);
        await ctx.reply(`⚠️ To'lovda muammo bo'ldi. Iltimos, @${SUPPORT_USERNAME} ga yozing (to'lov kodi: ${sp.telegram_payment_charge_id}).`).catch(() => {});
      }
      return;
    }
    if (res.duplicate || !res.product) return;
    if ('license' in res && res.license) {
      const l = res.license;
      const next = l.paidUntil ? fmtDate(new Date(l.paidUntil)) : '';
      if (l.groupId) {
        const g = await db.query.groups.findFirst({ where: eq(schema.groups.id, l.groupId) });
        await ctx.reply(`⭐ Rahmat! «${esc(g?.title ?? 'Guruh')}» guruhida bot faol.\nKeyingi to'lov sanasi: <b>${next}</b> (avtomatik).`, { parse_mode: 'HTML' });
        await ctx.api.sendMessage(l.groupId, `✅ Bot faollashtirildi. Keyingi to'lov: ${next}. O'yinlar ochiq 🎮`).catch(() => {});
      } else {
        await ctx.reply(`⭐ Rahmat! To'lov qabul qilindi.\nEndi botni guruhingizga qo'shing va <b>admin</b> qiling 👇\nKeyingi to'lov sanasi: <b>${next}</b> (har oy avtomatik).`,
          { parse_mode: 'HTML', reply_markup: new InlineKeyboard().url("➕ Botni guruhga qo'shish", addToGroupUrl(l.id)) });
      }
      return;
    }
    if ('groupId' in res && res.groupId) {
      const until = res.paidUntil ? fmtDate(new Date(res.paidUntil)) : '';
      await ctx.reply(`⭐ Rahmat! Guruh obunasi ${until} gacha faol.`);
      await ctx.api.sendMessage(res.groupId, `✅ ${esc(ctx.from.first_name)} guruh obunasini ${until} gacha uzaytirdi. Rahmat! O'yinlar ochiq 🎮`, { parse_mode: 'HTML' }).catch(() => {});
      return;
    }
    if ('tournamentId' in res && res.tournamentId) {
      await ctx.reply(`⭐ Rahmat! Turnirda yangi urinish ochildi. Turnir boshlangach o'ynash tugmasini bosing — eng yaxshi natijangiz hisoblanadi.`, {
        reply_markup: new InlineKeyboard().url("🏆 Turnirni ochish", link({ kind: 'tournament', id: res.tournamentId })),
      });
      return;
    }
    await ctx.reply(`⭐ Rahmat! "${res.product.title}" faollashtirildi.`);
  });

  // ───────── Admin (shaxsiy chat): tugmali menyu ─────────
  registerAdmin(bot);

  // Bot guruhga qo'shilganda / chiqarilganda
  bot.on('my_chat_member', async (ctx) => {
    const st = ctx.myChatMember.new_chat_member.status;
    if (isGroup(ctx) && ctx.chat) {
      await db.update(schema.groups).set({ isActive: st !== 'left' && st !== 'kicked' }).where(eq(schema.groups.id, ctx.chat.id));
      const old = ctx.myChatMember.old_chat_member.status;
      if ((st === 'member' || st === 'administrator') && (old === 'left' || old === 'kicked')) {
        // kim qo'shdi — litsenziyasi bo'lsa shu guruhga ulanadi
        await db.update(schema.groups).set({ addedBy: ctx.from.id }).where(eq(schema.groups.id, ctx.chat.id)).catch(() => {});
        const bound = await bindLicense(ctx.from.id, ctx.chat.id).catch(() => null);
        if (bound) await announceBound(ctx, bound.id);
      }
      if (st === 'administrator' && old !== 'administrator') {
        await ctx.reply("✅ Rahmat, endi men adminman — barcha o'yinlar to'liq ishlaydi. Boshlash: /quiz").catch(() => {});
      }
      if ((st === 'member' || st === 'administrator') && (old === 'left' || old === 'kicked')) {
        const a = await groupAccess(ctx.chat.id).catch(() => null);
        const paid = a && a.kind === 'trial' && a.until ? `\n🎁 Bepul sinov: ${fmtDate(a.until)} gacha, keyin oyiga ${a.price} ⭐ yoki kuniga ${a.dailyCoins} tanga (/guruh).` : a && a.kind === 'expired' ? `\n🔒 Bot ishlashi uchun guruh egasi uni yoqishi kerak: oyiga ${a.price} ⭐ yoki kuniga ${a.dailyCoins} tanga (/guruh).` : '';
        await ctx.reply(`Salom! 👋 Men guruhingizda viktorina va o'yinlar o'tkazaman.\nBoshlash: /quiz, /bayroq, /soztop, /zanjir, /shaxmat, /shashka, /billiard\nSo'z o'yinlari uchun meni guruhda <b>admin</b> qiling — shunda javoblaringizni o'qiy olaman.\nGuruhingiz endi <b>Guruhlar ligasi</b>da qatnashadi 🏆${paid}`, { parse_mode: 'HTML' }).catch(() => {});
      }
    }
  });

  // Oddiy guruh supergroup'ga aylanganda chat ID o'zgaradi: litsenziya, bepul belgisi va to'lov muddati yangi ID'ga ko'chiriladi
  bot.on(['message:migrate_to_chat_id', 'message:migrate_from_chat_id'], async (ctx) => {
    const m = ctx.message;
    const [from, to] = m.migrate_to_chat_id ? [ctx.chat.id, m.migrate_to_chat_id] : [m.migrate_from_chat_id!, ctx.chat.id];
    knownGroups.delete(to);
    await migrateGroup(from, to, 'title' in ctx.chat ? ctx.chat.title : undefined).catch((e) => console.error('[migrate]', from, to, e));
  });

  // Guruhdagi matnli javoblar (so'z o'yini)
  bot.on('message:text', async (ctx, next) => {
    if (isGroup(ctx) && !ctx.message.text.startsWith('/')) {
      const handled = (await sozTop.answerText(ctx.chat.id, ctx.from, ctx.message.text)) || (await zanjir.answerText(ctx.chat.id, ctx.from, ctx.message.text));
      if (!handled) await engine.answerText(ctx.chat.id, ctx.from, ctx.message.text);
    }
    await next();
  });

  bot.catch((err) => console.error('[bot]', err.error));
  return bot;
}

/** BotFather'dagi buyruqlar menyusi */
export async function setBotCommands(bot: Bot) {
  await bot.api.setMyCommands(BOT_COMMANDS);
}
