/**
 * Mini App dueli boshlanganda (ikkinchi o'yinchi havolani bosganda):
 *  - ikkala o'yinchiga botdan shaxsiy xabar: "Siz X bilan Y o'ynayapsiz"
 *  - guruhdagi chaqiruv xabari "A vs B — o'yin boshlandi" ga almashtiriladi (havola kuzatish uchun qoladi)
 */
import { InlineKeyboard, type Api } from 'grammy';
import { getGame, miniAppLink } from '@bilimdon/shared';
import { env } from '../config/env';
import { esc } from './gameResults';
import type { MatchStartedInfo } from '../realtime/rooms';

export function matchStartedTexts(info: MatchStartedInfo) {
  const def = getGame(info.gameSlug);
  const title = def?.title ?? info.gameSlug;
  const emoji = def?.emoji ?? '🎮';
  const [a, b] = info.players;
  return {
    dm: (meId: number) => {
      const opp = info.players.find((p) => p.userId !== meId);
      return `${emoji} Siz <b>${esc(opp?.name ?? 'raqib')}</b> bilan <b>${esc(title)}</b> o'yinini o'ynayapsiz!\nO'yinga qaytish uchun tugmani bosing.`;
    },
    group: `${emoji} <b>${esc(a?.name ?? '?')}</b> vs <b>${esc(b?.name ?? '?')}</b> — ${esc(title)} boshlandi!\n👀 Qolganlar kuzatishi mumkin.`,
  };
}

export async function notifyMatchStarted(api: Api, info: MatchStartedInfo) {
  const url = miniAppLink(env.BOT_USERNAME, env.MINIAPP_SHORT_NAME, { kind: 'session', sessionId: info.sessionId });
  const t = matchStartedTexts(info);
  const title = getGame(info.gameSlug)?.title ?? "O'yin";
  for (const p of info.players) {
    // Botga hech yozmagan foydalanuvchiga xabar borolmaydi (403) — bu normal holat
    await api.sendMessage(p.userId, t.dm(p.userId), { parse_mode: 'HTML', reply_markup: new InlineKeyboard().url(`▶️ ${title}ga qaytish`, url) }).catch(() => {});
  }
  if (info.chatId && info.chatMessageId) {
    await api.editMessageText(info.chatId, info.chatMessageId, t.group, { parse_mode: 'HTML', reply_markup: new InlineKeyboard().url('👀 Kuzatish', url) }).catch(() => {});
  }
}
