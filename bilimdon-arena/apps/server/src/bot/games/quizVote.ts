/**
 * Viktorina mavzusini guruh a'zolari ovoz berib tanlaydi.
 * /quiz → tugmalar (qiyinlik va mavzu guruhlari) → VOTE_MS davomida har kim bitta ovoz beradi
 * (qayta bosib o'zgartirish mumkin) → ko'p ovoz olgan rejim boshlanadi. Hech kim ovoz bermasa — aralash.
 * Shaxsiy chatda birinchi bosishda darhol boshlanadi.
 */
import { DIFFICULTY_NAMES, QUIZ_CATEGORIES, type QuizCategory } from '../../content/quiz';
import { esc } from '../rounds/render';
import type { Button, SentRef, Transport, UserRef } from '../rounds/types';

export const VOTE_MS = 12_000;

const CATEGORY_EMOJI: Record<QuizCategory, string> = {
  uzbekiston: '🇺🇿', tarix: '📜', geografiya: '🌍', fan: '🔬', biologiya: '🧬',
  matematika: '➗', adabiyot: '📚', texnologiya: '💻', sport: '⚽', umumiy: '💡',
};
const SHORT: Partial<Record<QuizCategory, string>> = { fan: 'Fizika va kimyo', adabiyot: 'Adabiyot' };

/** Ovoz variantlari: kalit → /quiz argumenti va tugma yozuvi */
export const VOTE_OPTIONS: { key: string; arg: string; label: string }[] = [
  { key: 'mix', arg: '', label: '🎲 Aralash' },
  { key: 'd1', arg: 'oson', label: `🟢 ${DIFFICULTY_NAMES[1]}` },
  { key: 'd2', arg: 'ortacha', label: `🟡 ${DIFFICULTY_NAMES[2]}` },
  { key: 'd3', arg: 'qiyin', label: `🔴 ${DIFFICULTY_NAMES[3]}` },
  ...(Object.keys(QUIZ_CATEGORIES) as QuizCategory[]).map((c) => ({ key: c, arg: c, label: `${CATEGORY_EMOJI[c]} ${SHORT[c] ?? QUIZ_CATEGORIES[c]}` })),
];
const byKey = new Map(VOTE_OPTIONS.map((o) => [o.key, o]));

function keyboard(token: string): Button[][] {
  const b = (k: string) => ({ text: byKey.get(k)!.label, data: `qv:${token}:${k}` });
  const cats = (Object.keys(QUIZ_CATEGORIES) as QuizCategory[]);
  const rows: Button[][] = [['d1', 'd2', 'd3'].map(b)];
  for (let i = 0; i < cats.length; i += 2) rows.push(cats.slice(i, i + 2).map(b));
  rows.push([b('mix')]);
  return rows;
}

interface Vote { closed: boolean; token: string; ref: SentRef | null; votes: Map<number, string>; timer: ReturnType<typeof setTimeout> | null; isPrivate: boolean }

export interface QuizVoteOptions {
  transport: Transport;
  /** ovoz yakunlanganda tanlangan /quiz argumenti bilan chaqiriladi */
  onChosen: (chatId: number, arg: string) => Promise<void>;
  voteMs?: number;
  random?: () => number;
}

export class QuizVote {
  private open = new Map<number, Vote>();
  constructor(private readonly o: QuizVoteOptions) {}

  isOpen = (chatId: number) => this.open.has(chatId);

  async start(chatId: number, isPrivate: boolean): Promise<void> {
    const v: Vote = { closed: false, token: Math.random().toString(36).slice(2, 7), ref: null, votes: new Map(), timer: null, isPrivate };
    this.open.set(chatId, v);
    const sec = Math.round((this.o.voteMs ?? VOTE_MS) / 1000);
    try {
      v.ref = await this.o.transport.send(chatId, {
        html: isPrivate
          ? '🧠 <b>Viktorina</b>\n\nRejimni tanlang:'
          : `🧠 <b>Viktorina</b> — mavzuga ovoz bering!\n\n<b>Qiyinlik bo'yicha:</b> 🟢 🟡 🔴 (barcha mavzulardan)\n<b>Mavzu bo'yicha:</b> pastdagi 10 bo'lim\n<b>Aralash:</b> hammasidan, osondan qiyinga\n\n⏱ ${sec} soniyadan keyin eng ko'p ovoz olgan rejim boshlanadi.`,
        buttons: keyboard(v.token),
      });
    } catch (e) {
      this.open.delete(chatId);
      throw e;
    }
    if (!isPrivate) v.timer = setTimeout(() => void this.close(chatId).catch(() => {}), this.o.voteMs ?? VOTE_MS);
  }

  /** Tugma bosilganda: qaytgan matn foydalanuvchiga toast bo'lib ko'rsatiladi */
  async vote(chatId: number, user: UserRef, data: string): Promise<string> {
    const [, token, key] = data.split(':');
    const v = this.open.get(chatId);
    const opt = key ? byKey.get(key) : undefined;
    if (!v || v.closed || v.token !== token || !opt) return '⌛ Ovoz berish yakunlangan';
    v.votes.set(user.id, opt.key);
    if (v.isPrivate) { await this.close(chatId); return `▶️ ${opt.label}`; }
    return `✅ Ovozingiz: ${opt.label}`;
  }

  cancel(chatId: number): boolean {
    const v = this.open.get(chatId);
    if (!v) return false;
    if (v.timer) clearTimeout(v.timer);
    this.open.delete(chatId);
    if (v.ref) void this.o.transport.edit(chatId, v.ref, { html: '⏹ Ovoz berish bekor qilindi.' }).catch(() => {});
    return true;
  }

  /** Ovozlarni sanash: eng ko'pi yutadi, teng bo'lsa tasodifiy; ovoz bo'lmasa — aralash */
  static winner(votes: Iterable<string>, random = Math.random): { key: string; counts: Map<string, number> } {
    const counts = new Map<string, number>();
    for (const k of votes) counts.set(k, (counts.get(k) ?? 0) + 1);
    const max = Math.max(0, ...counts.values());
    const top = [...counts].filter(([, n]) => n === max).map(([k]) => k);
    return { key: top.length ? top[Math.floor(random() * top.length)]! : 'mix', counts };
  }

  private async close(chatId: number) {
    const v = this.open.get(chatId);
    if (!v || v.closed) return;
    v.closed = true;
    if (v.timer) clearTimeout(v.timer);
    try {
      await this.announce(chatId, v);
    } finally {
      // chat o'yin boshlanguncha band turadi — oraliqda boshqa o'yin kirib qolmasin
      this.open.delete(chatId);
    }
  }

  private async announce(chatId: number, v: Vote) {
    const { key, counts } = QuizVote.winner(v.votes.values(), this.o.random);
    const opt = byKey.get(key)!;
    const tally = [...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${byKey.get(k)!.label} — ${n}`).join('\n');
    if (v.ref) {
      await this.o.transport.edit(chatId, v.ref, {
        html: `🧠 <b>Viktorina</b>\n\nTanlandi: <b>${esc(opt.label)}</b>` + (v.isPrivate ? '' : `\n\n${tally ? `🗳 Ovozlar:\n${esc(tally)}` : "Hech kim ovoz bermadi — aralash rejim."}`),
      }).catch(() => {});
    }
    await this.o.onChosen(chatId, opt.arg);
  }
}
