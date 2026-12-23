/**
 * "So'z top" (krokodil): boshlovchi bot bergan so'zni AYTMASDAN tushuntiradi, guruh chatga taxmin yozadi.
 *  - so'zni faqat boshlovchi ko'radi ("👁 So'zni ko'rish" tugmasi — shaxsiy ogohlantirish oynasida)
 *  - kim birinchi to'g'ri yozsa: +2 ball, boshlovchiga +1, endi u boshlovchi (yangi so'z unga ko'rinadi)
 *  - vaqt tugasa so'z ochiladi va "🙋 Men tushuntiraman" tugmasi — birinchi bosgan boshlovchi bo'ladi
 *  - ketma-ket 2 marta hech kim boshlovchi bo'lmasa yoki /stop — o'yin yakunlanadi, ballar reytingga yoziladi
 */
import { normalizeUz } from '@bilimdon/shared';
import { esc } from '../rounds/render';
import type { Button, SentRef, Transport, UserRef } from '../rounds/types';
import { cleanPhrase } from '../../modules/wordbank';

export interface SozTopOptions {
  transport: Transport;
  pool: () => Promise<{ word: string; topic: string }[]>;
  roundMs: () => Promise<number>;
  onFinish: (chatId: number, scores: { userId: number; name: string; points: number }[], startedAt: number) => Promise<void>;
  random?: () => number;
  /** "🙋 Men tushuntiraman" kutish vaqti */
  claimMs?: number;
}

interface Game {
  token: string;
  phase: 'round' | 'claim';
  leader: UserRef | null;
  word: string;
  topic: string;
  skips: number;
  used: Set<string>;
  scores: Map<number, { name: string; points: number }>;
  /** boshlovchi joriy so'zni birinchi marta ko'rgan vaqt (0 — hali ko'rmagan) */
  seenAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  ref: SentRef | null;
  startedAt: number;
  idleClaims: number;
}

export const mention = (u: UserRef) => `<a href="tg://user?id=${u.id}">${esc(u.first_name)}</a>`;
const MAX_SKIPS = 3;
/** boshlovchi so'zni ko'rgandan keyin eng kamida shuncha vaqt o'tishi kerak (ball uchun) */
export const MIN_GUESS_MS = 4000;

export class SozTop {
  private games = new Map<number, Game>();
  constructor(private readonly o: SozTopOptions) {}

  isOpen = (chatId: number) => this.games.has(chatId);

  async start(chatId: number, starter: UserRef) {
    const g: Game = { seenAt: 0, token: '', phase: 'round', leader: starter, word: '', topic: '', skips: 0, used: new Set(), scores: new Map(), timer: null, ref: null, startedAt: Date.now(), idleClaims: 0 };
    this.games.set(chatId, g);
    await this.o.transport.send(chatId, {
      html: `🎤 <b>So'z top</b> boshlandi!\n\n• Boshlovchi bot bergan so'zni <b>aytmasdan</b> tushuntiradi\n• Qolganlar javobni chatga yozadi\n• Topgan: +2 ball va keyingi boshlovchi, tushuntirgan: +1\n\nTo'xtatish: /stop`,
    }).catch(() => {});
    await this.newRound(chatId, g, starter);
  }

  private async pick(g: Game) {
    const pool = await this.o.pool();
    const rnd = this.o.random ?? Math.random;
    let w = pool[Math.floor(rnd() * pool.length)]!;
    for (let i = 0; i < 20 && g.used.has(w.word); i++) w = pool[Math.floor(rnd() * pool.length)]!;
    g.used.add(w.word);
    g.seenAt = 0;
    g.word = w.word;
    g.topic = w.topic;
  }

  private buttons(g: Game): Button[][] {
    return [[{ text: "👁 So'zni ko'rish", data: `st:${g.token}:see` }, { text: "🔄 Boshqa so'z", data: `st:${g.token}:skip` }]];
  }

  private async newRound(chatId: number, g: Game, leader: UserRef) {
    if (g.timer) clearTimeout(g.timer);
    g.phase = 'round';
    g.leader = leader;
    g.skips = 0;
    g.token = Math.random().toString(36).slice(2, 7);
    await this.pick(g);
    const ms = await this.o.roundMs();
    g.ref = await this.o.transport.send(chatId, {
      html: `🎤 Boshlovchi: ${mention(leader)}\n\n${mention(leader)}, <b>«👁 So'zni ko'rish»</b> tugmasini bosing va so'zni aytmasdan tushuntiring!\nQolganlar — javobni chatga yozing. ⏱ ${Math.round(ms / 1000)} soniya`,
      buttons: this.buttons(g),
    }).catch(() => null);
    const token = g.token;
    g.timer = setTimeout(() => void this.timeout(chatId, token).catch((e) => console.error('[soztop]', e)), ms);
  }

  /** Tugma bosilganda: qaytgan matn foydalanuvchiga ko'rsatiladi (alert=true — oyna) */
  async button(chatId: number, user: UserRef, data: string): Promise<{ text: string; alert?: boolean }> {
    const [, token, action] = data.split(':');
    const g = this.games.get(chatId);
    if (!g || g.token !== token) return { text: '⌛ Bu raund yakunlangan' };
    if (action === 'claim') {
      if (g.phase !== 'claim') return { text: 'Boshlovchi allaqachon tanlangan' };
      g.idleClaims = 0;
      await this.newRound(chatId, g, user);
      return { text: "Siz boshlovchisiz! «👁 So'zni ko'rish» ni bosing" };
    }
    if (g.phase !== 'round' || !g.leader) return { text: '⌛ Bu raund yakunlangan' };
    if (user.id !== g.leader.id) return { text: "Siz boshlovchi emassiz 🙂 So'zni topishga harakat qiling!", alert: true };
    if (action === 'skip') {
      if (g.skips >= MAX_SKIPS) return { text: `Bir raundda ${MAX_SKIPS} martadan ko'p almashtirib bo'lmaydi.\nSo'z: ${g.word}`, alert: true };
      g.skips++;
      await this.pick(g);
    }
    if (!g.seenAt) g.seenAt = Date.now();
    return { text: `🤫 So'z: ${g.word.toUpperCase()}\nMavzu: ${g.topic}\n\nUni aytmasdan tushuntiring!`, alert: true };
  }

  /** Guruhdagi matn: to'g'ri taxminmi? (true — xabar shu o'yinga tegishli bo'ldi) */
  async answerText(chatId: number, user: UserRef, text: string): Promise<boolean> {
    const g = this.games.get(chatId);
    if (!g || g.phase !== 'round' || !g.leader) return false;
    const guess = cleanPhrase(text);
    const target = cleanPhrase(g.word);
    if (user.id === g.leader.id) {
      // boshlovchi so'zni yozib yuborsa — so'z almashtiriladi
      if (` ${normalizeUz(text)} `.includes(` ${target} `) || guess === target) {
        await this.pick(g);
        await this.o.transport.send(chatId, { html: `⚠️ ${mention(user)}, so'zni aytish mumkin emas! So'z almashtirildi — «👁 So'zni ko'rish» ni qayta bosing.` }).catch(() => {});
        return true;
      }
      return false;
    }
    if (guess !== target) return false;
    if (g.timer) clearTimeout(g.timer);
    const leader = g.leader;
    g.phase = 'claim'; // parallel to'g'ri javoblar ikkinchi marta hisoblanmasin
    // Kelishib o'ynashga qarshi: boshlovchi so'zni ko'rmasdan yoki ko'rganidan keyin 4 soniya ichida topilsa — ball yo'q
    const honest = g.seenAt > 0 && Date.now() - g.seenAt >= MIN_GUESS_MS;
    if (honest) {
      this.add(g, user, 2);
      this.add(g, leader, 1);
    }
    if (g.ref) await this.o.transport.edit(chatId, g.ref, { html: `🎤 Boshlovchi: ${mention(leader)} — so'z topildi ✅` }).catch(() => {});
    const pts = honest ? `+2 ball ${mention(user)}ga, +1 ball ${mention(leader)}ga.` : '⚡ Juda tez topildi — bu safar ball berilmadi.';
    await this.o.transport.send(chatId, { html: `🎉 ${mention(user)} topdi! So'z: <b>${esc(g.word)}</b>\n${pts}\n\nEndi ${mention(user)} tushuntiradi 👇` }).catch(() => {});
    g.idleClaims = 0;
    await this.newRound(chatId, g, user);
    return true;
  }

  private add(g: Game, u: UserRef, points: number) {
    const s = g.scores.get(u.id) ?? { name: u.first_name, points: 0 };
    s.points += points;
    g.scores.set(u.id, s);
  }

  private async timeout(chatId: number, token: string) {
    const g = this.games.get(chatId);
    if (!g || g.token !== token) return;
    if (g.phase === 'claim') {
      // hech kim boshlovchi bo'lishni xohlamadi
      if (++g.idleClaims >= 2) return void (await this.finish(chatId, "Hech kim boshlovchi bo'lmadi"));
      g.token = Math.random().toString(36).slice(2, 7);
      await this.offerClaim(chatId, g, '');
      return;
    }
    if (g.ref) await this.o.transport.edit(chatId, g.ref, { html: `🎤 Boshlovchi: ${g.leader ? mention(g.leader) : '?'} — vaqt tugadi ⌛` }).catch(() => {});
    g.token = Math.random().toString(36).slice(2, 7);
    await this.offerClaim(chatId, g, `⌛ Vaqt tugadi, hech kim topmadi. So'z: <b>${esc(g.word)}</b>\n\n`);
  }

  private async offerClaim(chatId: number, g: Game, prefix: string) {
    g.phase = 'claim';
    g.leader = null;
    const claimMs = this.o.claimMs ?? 30_000;
    g.ref = await this.o.transport.send(chatId, {
      html: `${prefix}Keyingi so'zni kim tushuntiradi? Birinchi bosgan boshlovchi bo'ladi (${Math.round(claimMs / 1000)} s).`,
      buttons: [[{ text: '🙋 Men tushuntiraman', data: `st:${g.token}:claim` }]],
    }).catch(() => null);
    const token = g.token;
    g.timer = setTimeout(() => void this.timeout(chatId, token).catch((e) => console.error('[soztop]', e)), claimMs);
  }

  /** /stop yoki o'yin tabiiy tugashi */
  async finish(chatId: number, reason = "O'yin to'xtatildi") {
    const g = this.games.get(chatId);
    if (!g) return false;
    this.games.delete(chatId);
    if (g.timer) clearTimeout(g.timer);
    const rows = [...g.scores.entries()].map(([userId, s]) => ({ userId, ...s })).sort((a, b) => b.points - a.points);
    const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;
    await this.o.transport.send(chatId, {
      html: `🏁 <b>So'z top</b> yakunlandi. ${esc(reason)}.\n\n` +
        (rows.length ? rows.map((r, i) => `${medal(i)} ${esc(r.name)} — <b>${r.points}</b> ball`).join('\n') + '\n\nBallar guruh va umumiy reytingga qo\'shildi 🏆' : "Bu safar hech kim ball to'plamadi."),
    }).catch(() => {});
    if (rows.length) await this.o.onFinish(chatId, rows, g.startedAt).catch((e) => console.error('[soztop finish]', e));
    return true;
  }

  stop = (chatId: number) => this.finish(chatId);
}
