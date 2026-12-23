/**
 * Guruh chatidagi raundli o'yinlar dvigateli. Telegram'ga bog'liq emas: xabarlar `Transport` orqali.
 *
 *  - choice: 4 variantli tugmalar. Har kim bir marta bosadi; vaqt tugagach savol xabari
 *            to'g'ri javob + kim topdi / kim adashdi bilan almashtiriladi.
 *  - text:   javob chatga yoziladi (so'z o'yini) — birinchi to'g'ri yozgan raundni yutadi.
 *  Oxirida reyting: 🥇🥈🥉 va qolganlar to'g'ri javoblar soni bo'yicha. Mukofot — onFinish hook'da.
 *
 * Holat xotirada: server qayta ishga tushsa faol o'yinlar tugaydi (DB'ga hech narsa yozilmagan bo'ladi).
 */
import { normalizeUz } from '@bilimdon/shared';
import { rankPlayers, type Tally } from './scoring';
import { CAPTION_LIMIT, TEXT_LIMIT, choiceButtons, finalHtml, introHtml, revealButtons, revealChoiceHtml, revealTextHtml, roundHtml, roundMs, type ChoiceAnswer } from './render';
import type { FinishInfo, GameSpec, SentRef, Transport, UserRef } from './types';

export interface EngineOptions {
  transport: Transport;
  onFinish?: (info: FinishInfo) => Promise<void>;
  /** kirish xabaridan keyin birinchi savolgacha */
  introDelayMs?: number;
  /** natija ko'rsatilgandan keyin keyingi savolgacha */
  pauseMs?: number;
  now?: () => number;
}

interface Answer { option: number; ms: number }
interface ActiveGame {
  token: string;
  chatId: number;
  spec: GameSpec;
  index: number;
  startedAt: number;
  roundStartedAt: number;
  roundOpen: boolean;
  message: SentRef | null;
  answers: Map<number, Answer>;
  textWinner: { userId: number; ms: number } | null;
  textTries: Map<number, number>;
  players: Map<number, Tally>;
  timer: ReturnType<typeof setTimeout> | null;
}

export class UserError extends Error {}

const MAX_TEXT_TRIES = 6;

const displayName = (u: UserRef) => [u.first_name, u.last_name].filter(Boolean).join(' ').slice(0, 32) || 'Foydalanuvchi';

export class RoundEngine {
  private games = new Map<number, ActiveGame>();
  private readonly introDelayMs: number;
  private readonly pauseMs: number;
  private readonly now: () => number;

  constructor(private readonly opts: EngineOptions) {
    this.introDelayMs = opts.introDelayMs ?? 3000;
    this.pauseMs = opts.pauseMs ?? 3500;
    this.now = opts.now ?? Date.now;
  }

  isBusy = (chatId: number) => this.games.has(chatId);
  activeCount = () => this.games.size;

  async start(chatId: number, spec: GameSpec): Promise<void> {
    if (this.games.has(chatId)) throw new UserError("⏳ Bu chatda o'yin ketmoqda. Tugashini kuting yoki /stop.");
    if (!spec.rounds.length) throw new UserError("Savollar topilmadi.");
    const g: ActiveGame = {
      token: Math.random().toString(36).slice(2, 8), chatId, spec, index: -1, startedAt: this.now(), roundStartedAt: 0,
      roundOpen: false, message: null, answers: new Map(), textWinner: null, textTries: new Map(), players: new Map(), timer: null,
    };
    this.games.set(chatId, g);
    try {
      await this.opts.transport.send(chatId, { html: introHtml(spec) });
    } catch (e) {
      this.games.delete(chatId);
      throw e;
    }
    this.schedule(g, this.introDelayMs, () => this.nextRound(g));
  }

  stop(chatId: number): boolean {
    const g = this.games.get(chatId);
    if (!g) return false;
    if (g.timer) clearTimeout(g.timer);
    this.games.delete(chatId);
    return true;
  }

  /** Tugma bosildi: callback_data = q:<token>:<raund>:<variant>. Qaytadi: foydalanuvchiga ko'rsatiladigan qisqa matn. */
  answerChoice(chatId: number, user: UserRef, data: string): string {
    const [, token, round, opt] = data.split(':');
    const g = this.games.get(chatId);
    if (!g || g.token !== token || Number(round) !== g.index || !g.roundOpen) return '⌛ Bu savol yakunlangan';
    const r = g.spec.rounds[g.index];
    const option = Number(opt);
    if (r?.kind !== 'choice' || !(option >= 0 && option < r.options.length)) return '';
    const prev = g.answers.get(user.id);
    if (prev) return `Siz allaqachon javob berdingiz: ${r.options[prev.option]}`;
    // Vaqt chegarasini taymer belgilaydi (raund yopilguncha kelgan javob qabul qilinadi) — Telegram kechikishi jazolanmaydi
    const ms = Math.min(this.now() - g.roundStartedAt, roundMs(g.spec, r));
    g.answers.set(user.id, { option, ms });
    this.ensurePlayer(g, user);
    return `Javobingiz: ${r.options[option]} ✔️ Natija vaqt tugaganda`;
  }

  /** Chatga yozilgan matn (so'z o'yini). true — to'g'ri topildi. */
  async answerText(chatId: number, user: UserRef, text: string): Promise<boolean> {
    const g = this.games.get(chatId);
    const r = g?.spec.rounds[g.index];
    if (!g || r?.kind !== 'text' || !g.roundOpen || g.textWinner) return false;
    // Bitta savolga bir kishidan ko'pi bilan 6 ta taxmin (spam bilan javobni terib topishga qarshi)
    const tries = (g.textTries.get(user.id) ?? 0) + 1;
    g.textTries.set(user.id, tries);
    if (tries > MAX_TEXT_TRIES) return false;
    const guess = normalizeUz(text);
    if (!r.answers.some((a) => normalizeUz(a) === guess)) return false;
    const ms = Math.min(this.now() - g.roundStartedAt, roundMs(g.spec, r));
    g.textWinner = { userId: user.id, ms };
    this.ensurePlayer(g, user);
    if (g.timer) clearTimeout(g.timer);
    await this.reveal(g);
    return true;
  }

  // ─────────────────────────────────────────────

  private schedule(g: ActiveGame, ms: number, fn: () => Promise<void>) {
    g.timer = setTimeout(() => {
      if (this.games.get(g.chatId) !== g) return;
      fn().catch((e) => {
        console.error('[rounds]', g.spec.slug, e);
        this.stop(g.chatId);
      });
    }, ms);
  }

  private ensurePlayer(g: ActiveGame, user: UserRef) {
    if (!g.players.has(user.id)) g.players.set(user.id, { userId: user.id, name: displayName(user), correct: 0, totalMs: 0 });
  }

  private async nextRound(g: ActiveGame) {
    g.index += 1;
    if (g.index >= g.spec.rounds.length) return this.finish(g);
    const r = g.spec.rounds[g.index]!;
    g.answers = new Map();
    g.textWinner = null;
    g.textTries = new Map();
    const html = roundHtml(g.spec, g.index);
    const buttons = r.kind === 'choice' ? choiceButtons(r, (i) => `q:${g.token}:${g.index}:${i}`) : undefined;
    const photo = r.kind === 'choice' && r.photo ? { url: r.photo.url, fallbackHtml: `${html}\n\n${r.photo.fallback}` } : undefined;
    g.message = await this.opts.transport.send(g.chatId, { html, buttons, photo });
    g.roundStartedAt = this.now();
    g.roundOpen = true;
    this.schedule(g, roundMs(g.spec, r), () => this.reveal(g));
  }

  private async reveal(g: ActiveGame) {
    if (!g.roundOpen) return;
    g.roundOpen = false;
    const r = g.spec.rounds[g.index]!;
    if (r.kind === 'choice') {
      const answers: ChoiceAnswer[] = [...g.answers.entries()].map(([id, a]) => ({ name: g.players.get(id)!.name, option: a.option, ms: a.ms }));
      for (const [id, a] of g.answers) {
        if (a.option !== r.correct) continue;
        const p = g.players.get(id)!;
        p.correct += 1;
        p.totalMs += a.ms;
      }
      const limit = g.message?.isPhoto ? CAPTION_LIMIT : TEXT_LIMIT;
      if (g.message) {
        await this.opts.transport.edit(g.chatId, g.message, { html: revealChoiceHtml(g.spec, g.index, answers, limit), buttons: revealButtons(r, answers) }).catch(() => {});
      }
    } else {
      const w = g.textWinner;
      if (w) {
        const p = g.players.get(w.userId)!;
        p.correct += 1;
        p.totalMs += w.ms;
      }
      await this.opts.transport.send(g.chatId, { html: revealTextHtml(g.spec, g.index, w ? { name: g.players.get(w.userId)!.name, ms: w.ms } : null) }).catch(() => {});
    }
    this.schedule(g, g.spec.pauseMs ?? this.pauseMs, () => this.nextRound(g));
  }

  private async finish(g: ActiveGame) {
    this.games.delete(g.chatId);
    const standings = rankPlayers([...g.players.values()]);
    await this.opts.transport.send(g.chatId, { html: finalHtml(g.spec, standings) }).catch(() => {});
    if (standings.length && this.opts.onFinish) {
      await this.opts.onFinish({ chatId: g.chatId, spec: g.spec, token: g.token, startedAt: g.startedAt, standings }).catch((e) => console.error('[rounds] onFinish', e));
    }
  }
}
