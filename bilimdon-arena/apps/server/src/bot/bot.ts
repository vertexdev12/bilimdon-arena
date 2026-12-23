import { Bot, InlineKeyboard, type Context } from 'grammy';
import { eq } from 'drizzle-orm';
import { encodeStartParam, getGame, miniAppLink, parseStartParam } from '@bilimdon/shared';
import { notifyPlayerJoined, sessionWebApp } from '../modules/invites';
import { env, isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { upsertUser } from '../modules/users';
import { registerReferral } from '../modules/referral';
import { checkSubscription, addChannel, activeChannels, removeChannel, type SubscriptionResult } from '../modules/subscription';
import { getSetting, setSetting } from '../modules/settings';
import { createSession, getSession, setSessionMessage, openSessionForChat, cancelWaitingForChat } from '../modules/sessions';
import { setChatNotifier, esc } from '../modules/gameResults';
import { top, groupAllTime, globalRank } from '../modules/leaderboard';
import { validatePreCheckout, fulfillPayment, sendStarsInvoice } from '../modules/payments';
import { RoundEngine, UserError } from './rounds/engine';
import { telegramTransport } from './rounds/telegram';
import { CHAT_GAMES, type ChatGame } from './games';
import { quizGame } from './games/quiz';
import { QuizVote } from './games/quizVote';
import { rewardChatGame } from './games/rewards';
import { SozTop } from './games/soztop';
import { Zanjir } from './games/zanjir';
import { isKnownWord, soztopPool, starterWord } from '../modules/wordbank';
import { rewardPlayer } from '../modules/gameResults';
import { HELP_TEXT, START_TEXT, BOT_COMMANDS } from './texts';
import { listForUser, startAttempt, TournamentError } from '../modules/tournaments';
import { seeded } from '../content/random';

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

  setChatNotifier(async (chatId, text, replyTo) => {
    await bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}) });
  });

  const transport = telegramTransport(bot.api);
  const engine = new RoundEngine({ transport, onFinish: rewardChatGame });
  // So'z top va So'z zanjiri: guruhdagi navbatli o'yinlar (raundli dvigateldan tashqari)
  const wordGameFinish = (slug: string) => async (chatId: number, scores: { userId: number; points: number }[], startedAt: number) => {
    const groupId = chatId < 0 ? chatId : null;
    if (groupId) await db.insert(schema.groups).values({ id: groupId, title: 'Guruh' }).onConflictDoNothing();
    const durationSec = Math.round((Date.now() - startedAt) / 1000);
    for (const s of scores) {
      await rewardPlayer({ userId: s.userId, points: s.points, gameSlug: slug, groupId, reason: 'normal', durationSec, refId: `${slug}:${chatId}:${startedAt}` })
        .catch((e) => console.error(`[${slug}]`, e));
    }
  };
  const sozTop = new SozTop({
    transport, pool: soztopPool, roundMs: async () => (await getSetting('timing')).soztopSec * 1000, onFinish: wordGameFinish('soztop'),
  });
  const zanjir = new Zanjir({
    transport, isKnownWord, starterWord: () => starterWord(),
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
    const { created } = await upsertUser(ctx.from);
    const sp = parseStartParam(ctx.match);
    if (sp.kind === 'referral') await registerReferral(sp.referrerId, ctx.from.id, created);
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
    await ctx.reply(START_TEXT(esc(ctx.from.first_name)), { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.command('help', (ctx) => ctx.reply(HELP_TEXT, { parse_mode: 'HTML' }));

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
    if (!ctx.chat || !(await gate(ctx))) return;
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
    const stopped = engine.stop(ctx.chat.id) || quizVote.cancel(ctx.chat.id) || (await sozTop.stop(ctx.chat.id)) || (await zanjir.stop(ctx.chat.id));
    const duels = isGroup(ctx) ? await cancelWaitingForChat(ctx.chat.id) : 0;
    await ctx.reply(stopped || duels ? "⏹ O'yin to'xtatildi." : "Faol o'yin yo'q.");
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
      const [spec, tm] = await Promise.all([game.build({ chatId, arg: '', rnd: seeded(t.seed) }), getSetting('timing')]);
      await ctx.reply(`🏆 <b>${esc(t.title)}</b>\nBitta urinish — diqqat bilan o'ynang! Natija turnir jadvaliga yoziladi.`, { parse_mode: 'HTML' });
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
    if (!(await gate(ctx))) return;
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
    if (!(await gate(ctx))) return;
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
        all.map((r) => `${medal(r.rank)} ${esc(r.name)} — <b>${r.score}</b> ball · ${r.games} o'yin`).join('\n') +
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
      rows.map((r) => `${medal(r.rank)} ${esc(r.name)} — <b>${r.score}</b>`).join('\n') +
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
    const res = await fulfillPayment(ctx.from.id, ctx.message.successful_payment);
    if (res.duplicate || !res.product) return;
    if ('tournamentId' in res && res.tournamentId) {
      await ctx.reply(`⭐ Rahmat! Siz turnir qatnashchisisiz. Turnir boshlangach o'ynash tugmasini bosing.`, {
        reply_markup: new InlineKeyboard().url("🏆 Turnirni ochish", link({ kind: 'tournament', id: res.tournamentId })),
      });
      return;
    }
    await ctx.reply(`⭐ Rahmat! "${res.product.title}" faollashtirildi.`);
  });

  // ───────── Admin (shaxsiy chat) ─────────
  bot.command('admin', async (ctx) => {
    if (!ctx.from || !isAdmin(ctx.from.id)) return;
    const s = await getSetting('subscription');
    const chs = await activeChannels();
    await ctx.reply(
      `⚙️ <b>Majburiy obuna</b>: ${s.enabled ? 'YOQIQ' : 'o\'chiq'}\nGuruhlarda tekshirish: ${s.checkInGroups ? 'ha' : 'yo\'q'}\n` +
      `TG Premium istisno: ${s.exemptTelegramPremium ? 'ha' : 'yo\'q'} · Ilova Premium istisno: ${s.exemptAppPremium ? 'ha' : 'yo\'q'}\n\n` +
      `Kanallar (max 2):\n${chs.map((c) => `#${c.id} ${esc(c.title)} (${c.chatId})`).join('\n') || '—'}\n\n` +
      `/obuna on|off · /obuna_guruh on|off · /istisno tg|app on|off\n/kanal_qosh &lt;chat_id yoki @username&gt; · /kanal_ochir &lt;#id&gt;`,
      { parse_mode: 'HTML' },
    );
  });
  bot.command('obuna', async (ctx) => {
    if (!ctx.from || !isAdmin(ctx.from.id)) return;
    await setSetting('subscription', { enabled: ctx.match.trim() === 'on' });
    await ctx.reply('✅ Saqlandi');
  });
  bot.command('obuna_guruh', async (ctx) => {
    if (!ctx.from || !isAdmin(ctx.from.id)) return;
    await setSetting('subscription', { checkInGroups: ctx.match.trim() === 'on' });
    await ctx.reply('✅ Saqlandi');
  });
  bot.command('istisno', async (ctx) => {
    if (!ctx.from || !isAdmin(ctx.from.id)) return;
    const [who, v] = ctx.match.trim().split(/\s+/);
    await setSetting('subscription', who === 'tg' ? { exemptTelegramPremium: v === 'on' } : { exemptAppPremium: v === 'on' });
    await ctx.reply('✅ Saqlandi');
  });
  bot.command('kanal_qosh', async (ctx) => {
    if (!ctx.from || !isAdmin(ctx.from.id)) return;
    try {
      const chat = await ctx.api.getChat(ctx.match.trim());
      const me = await ctx.api.getChatMember(chat.id, ctx.me.id);
      if (me.status !== 'administrator') return void ctx.reply('⚠️ Avval botni kanalga ADMIN qiling (aks holda getChatMember ishlamaydi).');
      await addChannel({ chatId: chat.id, title: 'title' in chat ? chat.title ?? 'Kanal' : 'Kanal', username: 'username' in chat ? chat.username : undefined, inviteLink: 'invite_link' in chat ? chat.invite_link : undefined });
      await ctx.reply('✅ Kanal qo\'shildi');
    } catch (e) {
      await ctx.reply(`❌ ${(e as Error).message}`);
    }
  });
  bot.command('kanal_ochir', async (ctx) => {
    if (!ctx.from || !isAdmin(ctx.from.id)) return;
    await removeChannel(Number(ctx.match.replace('#', '')));
    await ctx.reply('🗑 O\'chirildi');
  });

  // Bot guruhga qo'shilganda / chiqarilganda
  bot.on('my_chat_member', async (ctx) => {
    const st = ctx.myChatMember.new_chat_member.status;
    if (isGroup(ctx) && ctx.chat) {
      await db.update(schema.groups).set({ isActive: st !== 'left' && st !== 'kicked' }).where(eq(schema.groups.id, ctx.chat.id));
      if (st === 'member' || st === 'administrator') {
        await ctx.reply("Salom! 👋 Men guruhingizda viktorina va o'yinlar o'tkazaman.\nBoshlash: /quiz, /bayroq, /soztop, /zanjir, /shaxmat, /shashka, /billiard\nSo'z o'yinlari uchun meni guruhda <b>admin</b> qiling — shunda javoblaringizni o'qiy olaman.\nGuruhingiz endi <b>Guruhlar ligasi</b>da qatnashadi 🏆", { parse_mode: 'HTML' }).catch(() => {});
      }
    }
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
