/** RoundEngine uchun Telegram transporti (grammY Api) */
import { InlineKeyboard, type Api } from 'grammy';
import type { Button, Transport } from './types';

const keyboard = (rows?: Button[][]) => {
  if (!rows) return undefined;
  const kb = new InlineKeyboard();
  rows.forEach((row, i) => {
    if (i) kb.row();
    for (const b of row) kb.text(b.text, b.data);
  });
  return kb;
};

const ignoreNotModified = (e: unknown) => {
  if (!String((e as Error)?.message).includes('message is not modified')) throw e;
};

export function telegramTransport(api: Api): Transport {
  return {
    async send(chatId, msg) {
      const reply_markup = keyboard(msg.buttons);
      if (msg.photo) {
        try {
          const m = await api.sendPhoto(chatId, msg.photo.url, { caption: msg.html, parse_mode: 'HTML', reply_markup });
          return { messageId: m.message_id, isPhoto: true };
        } catch (e) {
          console.warn('[rounds] rasm yuborilmadi, matn bilan davom etamiz:', (e as Error).message);
          const m = await api.sendMessage(chatId, msg.photo.fallbackHtml, { parse_mode: 'HTML', reply_markup });
          return { messageId: m.message_id, isPhoto: false };
        }
      }
      const m = await api.sendMessage(chatId, msg.html, { parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } });
      return { messageId: m.message_id, isPhoto: false };
    },
    async edit(chatId, ref, msg) {
      const reply_markup = keyboard(msg.buttons);
      if (ref.isPhoto) await api.editMessageCaption(chatId, ref.messageId, { caption: msg.html, parse_mode: 'HTML', reply_markup }).catch(ignoreNotModified);
      else await api.editMessageText(chatId, ref.messageId, msg.html, { parse_mode: 'HTML', reply_markup }).catch(ignoreNotModified);
    },
  };
}
