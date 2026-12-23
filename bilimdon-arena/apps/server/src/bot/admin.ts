/**
 * Bot admin menyusi (shaxsiy chatda /admin). Hammasi tugmalar bilan:
 * majburiy obuna, kanal qo'shish/o'chirish, guruh obunasi. Kanal qo'shishning 3 oson yo'li:
 *   1) kanaldan istalgan postni botga forward qilish
 *   2) @username yoki t.me/... havolasini yuborish
 *   3) botni kanalga admin qilish — bot o'zi «qo'shaymi?» deb so'raydi
 */
import { InlineKeyboard, type Bot, type Context } from 'grammy';
import { env, isAdmin } from '../config/env';
import { activeChannels, addChannel, removeChannel, MAX_MANDATORY_CHANNELS } from '../modules/subscription';
import { getSetting, setSetting } from '../modules/settings';
import { esc } from '../modules/gameResults';

/** Admin «kanal yuboring» rejimida (5 daqiqa) */
const waitingChannel = new Map<number, number>();
const WAIT_MS = 5 * 60_000;

const yes = (b: boolean) => (b ? '✅' : '❌');

async function menu() {
  const [s, chs, ga] = await Promise.all([getSetting('subscription'), activeChannels(), getSetting('groupAccess')]);
  const lines = [
    '⚙️ <b>Admin menyusi</b>',
    '',
    `📢 <b>Majburiy obuna:</b> ${s.enabled ? 'yoqilgan' : "o'chiq"}`,
    chs.length
      ? chs.map((c, i) => `   ${i + 1}. ${esc(c.title)}${c.username ? ` (@${esc(c.username.replace(/^@/, ''))})` : ''}`).join('\n')
      : "   Kanal qo'shilmagan",
    '',
    `💳 <b>Guruh obunasi:</b> ${ga.enabled ? `yoqilgan — oyiga ${ga.monthlyStars} ⭐ yoki kuniga ${ga.dailyCoins} tanga, sinov ${ga.trialDays} kun (narxlar: Admin panel → Sozlamalar)` : "o'chiq (hamma guruhlar bepul)"}`,
    '',
    '<i>Narxlar, vaqtlar va boshqa sozlamalar — Mini App ichidagi Admin panelda.</i>',
  ];
  const kb = new InlineKeyboard()
    .text(`${yes(s.enabled)} Majburiy obuna`, 'adm:sub').row()
    .text(`${yes(s.checkInGroups)} Guruhda ham tekshirish`, 'adm:subg').row()
    .text(`${yes(s.exemptTelegramPremium)} TG Premium ozod`, 'adm:extg')
    .text(`${yes(s.exemptAppPremium)} Ilova Premium ozod`, 'adm:exapp').row();
  if (chs.length < MAX_MANDATORY_CHANNELS) kb.text("➕ Kanal qo'shish", 'adm:addch').row();
  for (const c of chs) kb.text(`🗑 ${c.title.slice(0, 28)}`, `adm:rm:${c.id}`).row();
  kb.text(`${yes(ga.enabled)} Guruh obunasi (pullik)`, 'adm:ga').row();
  kb.webApp('📊 Admin panel (Mini App)', env.WEBAPP_URL);
  return { text: lines.join('\n'), kb };
}

async function showMenu(ctx: Context, edit = false) {
  const m = await menu();
  if (edit) await ctx.editMessageText(m.text, { parse_mode: 'HTML', reply_markup: m.kb }).catch(() => {});
  else await ctx.reply(m.text, { parse_mode: 'HTML', reply_markup: m.kb });
}

/** @username, t.me/username, t.me/c/123/…, -100… → getChat uchun identifikator */
export function parseChannelRef(text: string): string | number | null {
  const t = text.trim();
  if (/^-100\d{5,}$/.test(t)) return Number(t);
  const m = t.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,31})(?:\/\d+)?\/?$/i) ?? t.match(/^@?([A-Za-z][A-Za-z0-9_]{3,31})$/);
  if (m) return `@${m[1]}`;
  const c = t.match(/t\.me\/c\/(\d{5,})/);
  if (c) return Number(`-100${c[1]}`);
  return null;
}

/** Kanalni tekshirib qo'shadi: bot admin bo'lishi shart (aks holda a'zolikni tekshira olmaydi) */
async function tryAddChannel(ctx: Context, ref: string | number): Promise<string> {
  try {
    const chat = await ctx.api.getChat(ref);
    if (chat.type !== 'channel' && chat.type !== 'supergroup') return "❌ Bu kanal yoki guruh emas.";
    const me = await ctx.api.getChatMember(chat.id, ctx.me.id).catch(() => null);
    if (me?.status !== 'administrator') {
      return `⚠️ Avval botni «${esc('title' in chat ? chat.title ?? '' : '')}» ga <b>admin</b> qiling (Kanal → Adminlar → Admin qo'shish → @${env.BOT_USERNAME}). Keyin qayta yuboring.`;
    }
    const username = 'username' in chat ? chat.username : undefined;
    let inviteLink = 'invite_link' in chat ? chat.invite_link : undefined;
    if (!username && !inviteLink) inviteLink = await ctx.api.exportChatInviteLink(chat.id).catch(() => undefined);
    const title = 'title' in chat ? chat.title ?? 'Kanal' : 'Kanal';
    await addChannel({ chatId: chat.id, title, username, inviteLink });
    return `✅ «${esc(title)}» majburiy obunaga qo'shildi.${!username && !inviteLink ? "\n⚠️ Havola olinmadi — botga «Taklif havolasi» huquqini bering." : ''}`;
  } catch (e) {
    const msg = (e as Error).message;
    if (/chat not found/i.test(msg)) return "❌ Kanal topilmadi. Bot kanalga qo'shilganini va havola to'g'riligini tekshiring.";
    return `❌ ${esc(msg)}`;
  }
}

export function registerAdmin(bot: Bot) {
  const admin = (ctx: Context) => !!ctx.from && isAdmin(ctx.from.id);

  bot.command('admin', async (ctx) => {
    if (!admin(ctx)) return;
    if (ctx.chat?.type !== 'private') return void ctx.reply('⚙️ Admin menyusi botning shaxsiy chatida: botga /admin yozing.');
    await showMenu(ctx);
  });

  bot.callbackQuery(/^adm:/, async (ctx) => {
    if (!admin(ctx)) return ctx.answerCallbackQuery({ text: "Ruxsat yo'q" });
    const [, action, arg] = ctx.callbackQuery.data.split(':');
    const s = await getSetting('subscription');
    let note = '✅ Saqlandi';
    switch (action) {
      case 'sub': await setSetting('subscription', { enabled: !s.enabled }); break;
      case 'subg': await setSetting('subscription', { checkInGroups: !s.checkInGroups }); break;
      case 'extg': await setSetting('subscription', { exemptTelegramPremium: !s.exemptTelegramPremium }); break;
      case 'exapp': await setSetting('subscription', { exemptAppPremium: !s.exemptAppPremium }); break;
      case 'ga': {
        const ga = await getSetting('groupAccess');
        await setSetting('groupAccess', { enabled: !ga.enabled });
        note = ga.enabled ? "Guruh obunasi o'chirildi — hamma guruhlar bepul" : `Guruh obunasi yoqildi: oyiga ${ga.monthlyStars} ⭐ yoki kuniga ${ga.dailyCoins} tanga`;
        break;
      }
      case 'rm': await removeChannel(Number(arg)); note = "🗑 Kanal o'chirildi"; break;
      case 'addch':
        waitingChannel.set(ctx.from.id, Date.now());
        await ctx.answerCallbackQuery();
        await ctx.reply(
          "📢 <b>Kanal qo'shish</b>\n\n" +
          `1. Botni kanalga <b>admin</b> qiling (@${env.BOT_USERNAME}).\n` +
          '2. Keyin shu yerga quyidagilardan birini yuboring:\n' +
          "   • kanaldan istalgan postni <b>forward</b> qiling, yoki\n" +
          '   • kanal havolasini yozing: <code>@kanal</code> yoki <code>https://t.me/kanal</code>\n\n' +
          "Bekor qilish: /admin",
          { parse_mode: 'HTML' },
        );
        return;
      case 'addid': {
        const r = await tryAddChannel(ctx, Number(arg));
        await ctx.answerCallbackQuery();
        await ctx.editMessageText(r, { parse_mode: 'HTML' }).catch(() => {});
        await showMenu(ctx);
        return;
      }
      case 'no':
        await ctx.answerCallbackQuery({ text: 'Mayli' });
        await ctx.deleteMessage().catch(() => {});
        return;
    }
    await ctx.answerCallbackQuery({ text: note });
    await showMenu(ctx, true);
  });

  // Kanal kutilayotganda: forward yoki havola
  bot.on('message', async (ctx, next) => {
    if (ctx.chat.type !== 'private' || !admin(ctx)) return next();
    const at = waitingChannel.get(ctx.from.id);
    if (!at || Date.now() - at > WAIT_MS) return next();
    const origin = ctx.message.forward_origin;
    let ref: string | number | null = null;
    if (origin?.type === 'channel') ref = origin.chat.id;
    else if (origin?.type === 'chat') ref = origin.sender_chat.id;
    else if (ctx.message.text && !ctx.message.text.startsWith('/')) ref = parseChannelRef(ctx.message.text);
    if (ref === null) {
      if (ctx.message.text?.startsWith('/')) { waitingChannel.delete(ctx.from.id); return next(); }
      return void ctx.reply("Tushunmadim 🙂 Kanaldan postni forward qiling yoki <code>@kanal</code> havolasini yuboring. Bekor qilish: /admin", { parse_mode: 'HTML' });
    }
    waitingChannel.delete(ctx.from.id);
    await ctx.reply(await tryAddChannel(ctx, ref), { parse_mode: 'HTML' });
    await showMenu(ctx);
  });

  // Botni kanalga admin qilishganda — qo'shgan adminga taklif
  bot.on('my_chat_member', async (ctx, next) => {
    const upd = ctx.myChatMember;
    if (upd.chat.type === 'channel' && upd.new_chat_member.status === 'administrator' && isAdmin(upd.from.id)) {
      const chs = await activeChannels();
      if (chs.length < MAX_MANDATORY_CHANNELS && !chs.some((c) => c.chatId === upd.chat.id)) {
        await ctx.api.sendMessage(upd.from.id, `📢 Bot «${esc(upd.chat.title ?? 'kanal')}» kanaliga admin qilindi.\nUni majburiy obunaga qo'shaymi?`, {
          parse_mode: 'HTML',
          reply_markup: new InlineKeyboard().text("✅ Ha, qo'shish", `adm:addid:${upd.chat.id}`).text("Yo'q", 'adm:no'),
        }).catch(() => {});
      }
    }
    await next();
  });
}
