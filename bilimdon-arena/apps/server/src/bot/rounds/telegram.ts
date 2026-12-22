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

/**
 * Guruhga daqiqasiga ~20 xabar chegarasi bor. 3 soniyalik raundlarda unga yetish mumkin —
 * Telegram 429 qaytarsa, aytilgan vaqt kutib qayta urinamiz (o'yin to'xtab qolmasin).
 */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const err = e as { error_code?: number; parameters?: { retry_after?: number } };
      if (err.error_code !== 429 || i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, Math.min(err.parameters?.retry_after ?? 3, 15) * 1000));
    }
  }
}

const ignoreNotModified = (e: unknown) => {
  if (!String((e as Error)?.message).includes('message is not modified')) throw e;
};

export function telegramTransport(api: Api): Transport {
  return {
    async send(chatId, msg) {
      const reply_markup = keyboard(msg.buttons);
      if (msg.photo) {
        try {
          const url = msg.photo.url;
          const m = await withRetry(() => api.sendPhoto(chatId, url, { caption: msg.html, parse_mode: 'HTML', reply_markup }));
          return { messageId: m.message_id, isPhoto: true };
        } catch (e) {
          console.warn('[rounds] rasm yuborilmadi, matn bilan davom etamiz:', (e as Error).message);
          const fb = msg.photo.fallbackHtml;
          const m = await withRetry(() => api.sendMessage(chatId, fb, { parse_mode: 'HTML', reply_markup }));
          return { messageId: m.message_id, isPhoto: false };
        }
      }
      const m = await withRetry(() => api.sendMessage(chatId, msg.html, { parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } }));
      return { messageId: m.message_id, isPhoto: false };
    },
    async edit(chatId, ref, msg) {
      const reply_markup = keyboard(msg.buttons);
      if (ref.isPhoto) await withRetry(() => api.editMessageCaption(chatId, ref.messageId, { caption: msg.html, parse_mode: 'HTML', reply_markup })).catch(ignoreNotModified);
      else await withRetry(() => api.editMessageText(chatId, ref.messageId, msg.html, { parse_mode: 'HTML', reply_markup })).catch(ignoreNotModified);
    },
  };
}
