import { Bot, InlineKeyboard, type Context } from 'grammy';
import { eq } from 'drizzle-orm';
import { getGame, miniAppLink, parseStartParam } from '@bilimdon/shared';
import { env, isAdmin } from '../config/env';
import { db, schema } from '../db/client';
import { upsertUser } from '../modules/users';
import { registerReferral } from '../modules/referral';
import { checkSubscription, addChannel, activeChannels, removeChannel, type SubscriptionResult } from '../modules/subscription';
import { getSetting, setSetting } from '../modules/settings';
import { createSession, setSessionMessage } from '../modules/sessions';
import { setChatNotifier, esc } from '../modules/gameResults';
import { top } from '../modules/leaderboard';
import { validatePreCheckout, fulfillPayment, sendStarsInvoice } from '../modules/payments';
import { RoundEngine, UserError } from './rounds/engine';
import { telegramTransport } from './rounds/telegram';
import { CHAT_GAMES, type ChatGame } from './games';
import { rewardChatGame } from './games/rewards';
import { HELP_TEXT, START_TEXT, BOT_COMMANDS } from './texts';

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

  const engine = new RoundEngine({ transport: telegramTransport(bot.api), onFinish: rewardChatGame });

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
    if (engine.isBusy(ctx.chat.id)) return void ctx.reply("⏳ Bu chatda o'yin ketmoqda. Tugashini kuting yoki /stop.");
    try {
      const spec = await game.build({ chatId: ctx.chat.id, arg: typeof ctx.match === 'string' ? ctx.match : '' });
      await engine.start(ctx.chat.id, spec);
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
    await ctx.reply(engine.stop(ctx.chat.id) ? "⏹ O'yin to'xtatildi." : "Faol o'yin yo'q.");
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

  // ───────── Mini App o'yinlari (guruhdan chaqiruv) ─────────
  const startMiniAppGame = async (ctx: Context, slug: string) => {
    if (!ctx.chat || !ctx.from) return;
    if (!(await gate(ctx))) return;
    const def = getGame(slug)!;
    const sessionId = await createSession({ gameSlug: slug, creatorId: ctx.from.id, chatId: isGroup(ctx) ? ctx.chat.id : null });
    const url = link({ kind: 'session', sessionId });
    // Guruhlarda web_app tugmasi ishlamaydi -> Mini App direct link (t.me/<bot>/<app>?startapp=s_<id>)
    const kb = new InlineKeyboard().url(`${def.emoji} O'yinni ochish`, url);
    const msg = await ctx.reply(
      `${def.emoji} <b>${esc(ctx.from.first_name)}</b> ${def.title} o'ynashga chaqirmoqda!\n` +
      `Birinchi qo'shilgan raqib bo'ladi, qolganlar kuzatishi mumkin 👀\nSessiya: <code>${sessionId}</code>`,
      { parse_mode: 'HTML', reply_markup: kb },
    );
    await setSessionMessage(sessionId, msg.message_id);
  };
  bot.command('shaxmat', (ctx) => startMiniAppGame(ctx, 'shaxmat'));
  bot.command('xo', (ctx) => startMiniAppGame(ctx, 'xo'));

  bot.command('bolta', (ctx) => ctx.reply("🪓 <b>Bolta</b> — chinorni kesing, shoxlardan va chaqmoqdan qoching! Eng yaxshi natija reytingga yoziladi.", {
    parse_mode: 'HTML', reply_markup: new InlineKeyboard().url("🪓 O'ynash", link({ kind: 'game', slug: 'bolta' })),
  }));

  bot.command('kunlik', (ctx) => ctx.reply('📅 Bugungi 5 harfli so\'z sizni kutmoqda!', {
    reply_markup: new InlineKeyboard().url('🔤 Kunlik so\'zni ochish', link({ kind: 'daily' })),
  }));

  // ───────── Reytinglar ─────────
  bot.command('reyting', async (ctx) => {
    if (!isGroup(ctx) || !ctx.chat) return void ctx.reply('Bu buyruq guruhda ishlaydi. Global reyting — Mini App\'da.');
    const rows = await top({ scope: 'group', groupId: ctx.chat.id, limit: 10 });
    if (!rows.length) return void ctx.reply('Bu hafta hali ball yo\'q. /quiz bilan boshlang!');
    await ctx.reply(`🧠 <b>Haftaning eng aqlli a'zolari</b>\n\n${rows.map((r) => `${r.rank}. ${esc(r.name)} — ${r.score}`).join('\n')}`, { parse_mode: 'HTML' });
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
    if (!res.duplicate && res.product) await ctx.reply(`⭐ Rahmat! "${res.product.title}" faollashtirildi.`);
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
        await ctx.reply("Salom! 👋 Men guruhingizda viktorina va o'yinlar o'tkazaman.\nBoshlash: /quiz, /bayroq, /matematika, /soz, /shaxmat, /xo\nGuruhingiz endi <b>Guruhlar ligasi</b>da qatnashadi 🏆", { parse_mode: 'HTML' }).catch(() => {});
      }
    }
  });

  // Guruhdagi matnli javoblar (so'z o'yini)
  bot.on('message:text', async (ctx, next) => {
    if (isGroup(ctx) && !ctx.message.text.startsWith('/')) {
      await engine.answerText(ctx.chat.id, ctx.from, ctx.message.text);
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
