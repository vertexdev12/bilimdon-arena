/**
 * "So'z zanjiri": o'yinchilar navbat bilan oldingi so'zning oxirgi harfiga so'z aytadi.
 *  1) /zanjir → qo'shilish oynasi (➕ Qo'shilaman), boshlagan odam "▶️ Boshlash" ni erta bosishi mumkin
 *  2) bot birinchi so'zni beradi, navbatdagi o'yinchini belgilab "«K» harfiga so'z ayting" deydi
 *  3) vaqt ichida (standart 20 s) to'g'ri so'z yozilmasa — o'yinchi chiqib ketadi, o'sha harf keyingisiga o'tadi
 *  4) qoidalar: bitta so'z, shu harf bilan boshlanadi, avval aytilmagan, lug'atda bor
 *  5) bitta o'yinchi qolganda u g'olib
 */
import { esc } from '../rounds/render';
import type { SentRef, Transport, UserRef } from '../rounds/types';
import { chainLetter, cleanWord, firstLetter } from '../../modules/wordbank';
import { mention } from './soztop';

export interface ZanjirOptions {
  transport: Transport;
  isKnownWord: (w: string) => Promise<boolean>;
  /** lug'atda topilmagan so'z (admin keyin ko'rib chiqishi uchun yozib qo'yiladi) */
  onUnknownWord?: (chatId: number, word: string) => void;
  /** ism yoki joy nomimi — javobda belgilanadi */
  isProperName?: (w: string) => boolean;
  starterWord: () => string;
  timing: () => Promise<{ turnMs: number; joinMs: number }>;
  onFinish: (chatId: number, scores: { userId: number; name: string; points: number }[], startedAt: number) => Promise<void>;
}

interface Player extends UserRef { words: number }
interface Game {
  phase: 'join' | 'play';
  joinEditQueued?: boolean;
  token: string;
  starterId: number;
  players: Player[];
  /** o'yinda qolganlar (players ichidan) */
  alive: Player[];
  turn: number;
  letter: string;
  used: Set<string>;
  timer: ReturnType<typeof setTimeout> | null;
  joinRef: SentRef | null;
  startedAt: number;
  /** tekshiruv paytida ikkinchi javob qabul qilinmasin */
  busy: boolean;
}

const MAX_PLAYERS = 30;
const L = (l: string) => `«${l.toUpperCase()}»`;

export class Zanjir {
  private games = new Map<number, Game>();
  constructor(private readonly o: ZanjirOptions) {}

  isOpen = (chatId: number) => this.games.has(chatId);

  async start(chatId: number, starter: UserRef) {
    const g: Game = {
      phase: 'join', token: Math.random().toString(36).slice(2, 7), starterId: starter.id, players: [{ ...starter, words: 0 }], alive: [],
      turn: 0, letter: '', used: new Set(), timer: null, joinRef: null, startedAt: Date.now(), busy: false,
    };
    this.games.set(chatId, g);
    const { joinMs } = await this.o.timing();
    g.joinRef = await this.o.transport.send(chatId, { html: this.joinText(g, `➕ Qo'shilish uchun tugmani bosing (${Math.round(joinMs / 1000)} s). Kamida 2 kishi kerak.`), buttons: this.joinButtons(g) }).catch(() => null);
    const token = g.token;
    g.timer = setTimeout(() => void this.begin(chatId, token).catch((e) => console.error('[zanjir]', e)), joinMs);
  }

  private joinText(g: Game, footer = '') {
    return `🔗 <b>So'z zanjiri</b>\n\nOldingi so'zning oxirgi harfiga so'z ayting. Navbatingizda javob bermasangiz — o'yindan chiqasiz. Oxirgi qolgan g'olib!\n` +
      `Qoidalar: bitta so'z · takrorlash mumkin emas · lug'atdagi o'zbekcha so'z, ism yoki joy nomi (kirillcha ham bo'ladi)\n\n` +
      `<b>Qatnashchilar (${g.players.length}):</b> ${g.players.map((p) => esc(p.first_name)).join(', ')}\n\n` +
      footer;
  }
  private joinButtons(g: Game) {
    return [[{ text: "➕ Qo'shilaman", data: `zj:${g.token}:join` }, { text: '▶️ Boshlash', data: `zj:${g.token}:go` }]];
  }

  async button(chatId: number, user: UserRef, data: string): Promise<{ text: string; alert?: boolean }> {
    const [, token, action] = data.split(':');
    const g = this.games.get(chatId);
    if (!g || g.token !== token || g.phase !== 'join') return { text: "⌛ Qo'shilish yakunlangan" };
    if (action === 'join') {
      if (g.players.some((p) => p.id === user.id)) return { text: "Siz allaqachon qo'shilgansiz ✅" };
      if (g.players.length >= MAX_PLAYERS) return { text: `Ko'pi bilan ${MAX_PLAYERS} kishi` };
      g.players.push({ ...user, words: 0 });
      // Ko'p kishi ketma-ket bossa — ro'yxat 1,5 soniyada bir marta yangilanadi (Telegram limitiga tushmaslik uchun)
      if (g.joinRef && !g.joinEditQueued) {
        g.joinEditQueued = true;
        setTimeout(() => {
          g.joinEditQueued = false;
          if (this.games.get(chatId) !== g || g.phase !== 'join' || !g.joinRef) return;
          void this.o.transport.edit(chatId, g.joinRef, { html: this.joinText(g, "➕ Qo'shilish uchun tugmani bosing. Kamida 2 kishi kerak."), buttons: this.joinButtons(g) }).catch(() => {});
        }, 1500);
      }
      return { text: "Qo'shildingiz! ✅" };
    }
    if (action === 'go') {
      if (user.id !== g.starterId) return { text: "Faqat o'yinni boshlagan odam erta boshlay oladi" };
      if (g.players.length < 2) return { text: 'Kamida 2 kishi kerak', alert: true };
      await this.begin(chatId, g.token);
      return { text: 'Boshladik!' };
    }
    return { text: '' };
  }

  private async begin(chatId: number, token: string) {
    const g = this.games.get(chatId);
    if (!g || g.token !== token || g.phase !== 'join') return;
    if (g.timer) clearTimeout(g.timer);
    if (g.joinRef) await this.o.transport.edit(chatId, g.joinRef, { html: this.joinText(g) }).catch(() => {});
    if (g.players.length < 2) {
      this.games.delete(chatId);
      await this.o.transport.send(chatId, { html: "🔗 So'z zanjiri uchun kamida 2 kishi kerak edi. Qaytadan: /zanjir" }).catch(() => {});
      return;
    }
    g.phase = 'play';
    g.token = Math.random().toString(36).slice(2, 7);
    g.alive = [...g.players];
    const first = this.o.starterWord();
    g.used.add(cleanWord(first));
    g.letter = chainLetter(first);
    await this.o.transport.send(chatId, { html: `🔗 Boshladik! Birinchi so'z: <b>${esc(first.toUpperCase())}</b>` }).catch(() => {});
    await this.nextTurn(chatId, g);
  }

  private async nextTurn(chatId: number, g: Game) {
    if (g.timer) clearTimeout(g.timer);
    const p = g.alive[g.turn % g.alive.length]!;
    const { turnMs } = await this.o.timing();
    g.token = Math.random().toString(36).slice(2, 7);
    await this.o.transport.send(chatId, { html: `👉 ${mention(p)}, ${L(g.letter)} harfiga so'z ayting! ⏱ ${Math.round(turnMs / 1000)} s` }).catch(() => {});
    const token = g.token;
    g.timer = setTimeout(() => void this.timeout(chatId, token).catch((e) => console.error('[zanjir]', e)), turnMs);
  }

  private async timeout(chatId: number, token: string) {
    const g = this.games.get(chatId);
    if (!g || g.token !== token || g.phase !== 'play') return;
    const idx = g.turn % g.alive.length;
    const out = g.alive[idx]!;
    g.alive.splice(idx, 1);
    await this.o.transport.send(chatId, { html: `⏰ ${mention(out)} vaqtida javob bermadi va o'yindan chiqdi. Qoldi: ${g.alive.length}` }).catch(() => {});
    if (g.alive.length <= 1) return void (await this.finish(chatId));
    g.turn = idx % g.alive.length; // o'sha harf keyingi o'yinchiga
    await this.nextTurn(chatId, g);
  }

  /** Guruhdagi matn: navbatdagi o'yinchining javobimi? */
  async answerText(chatId: number, user: UserRef, text: string): Promise<boolean> {
    const g = this.games.get(chatId);
    if (!g || g.phase !== 'play' || g.busy) return false;
    const idx = g.turn % g.alive.length;
    const p = g.alive[idx]!;
    if (p.id !== user.id) return false;
    const parts = text.trim().split(/\s+/);
    const reject = (why: string) => this.o.transport.send(chatId, { html: `❌ ${why} Yana urinib ko'ring.` }).then(() => true, () => true);
    if (parts.length !== 1) return reject("Faqat bitta so'z yozing.");
    const word = cleanWord(parts[0]!);
    if (!/^[a-z']+(-[a-z']+)?$/.test(word) || word.length < 2) return reject("O'zbekcha lotin harflarida yozing.");
    if (firstLetter(word) !== g.letter) return reject(`So'z ${L(g.letter)} harfi bilan boshlanishi kerak.`);
    if (g.used.has(word)) return reject(`«${esc(word)}» allaqachon aytilgan.`);
    g.busy = true;
    try {
      if (!(await this.o.isKnownWord(word))) {
        this.o.onUnknownWord?.(chatId, word);
        return reject(`«${esc(word)}» lug'atda topilmadi (adminga yuborildi).`);
      }
      if (this.games.get(chatId) !== g || g.alive[g.turn % g.alive.length] !== p) return true; // shu orada vaqt tugagan
      g.used.add(word);
      p.words++;
      g.letter = chainLetter(word);
      g.turn = (idx + 1) % g.alive.length;
      const tag = this.o.isProperName?.(word) ? ' <i>(ism/joy nomi)</i>' : '';
      await this.o.transport.send(chatId, { html: `✅ <b>${esc(word)}</b>${tag} → keyingi harf ${L(g.letter)}` }).catch(() => {});
      await this.nextTurn(chatId, g);
      return true;
    } finally {
      g.busy = false;
    }
  }

  async finish(chatId: number, reason?: string) {
    const g = this.games.get(chatId);
    if (!g) return false;
    this.games.delete(chatId);
    if (g.timer) clearTimeout(g.timer);
    if (g.phase === 'join') {
      await this.o.transport.send(chatId, { html: "🔗 So'z zanjiri bekor qilindi." }).catch(() => {});
      return true;
    }
    const winner = g.alive.length === 1 ? g.alive[0]! : null;
    // ball: har bir to'g'ri so'z +1, g'olibga +5
    const rows = g.players.map((p) => ({ userId: p.id, name: p.first_name, points: p.words + (p === winner ? 5 : 0) }))
      .filter((r) => r.points > 0).sort((a, b) => b.points - a.points);
    await this.o.transport.send(chatId, {
      html: (winner ? `🏆 G'olib: ${mention(winner)}! (+5 ball)\n` : `🏁 So'z zanjiri to'xtatildi${reason ? `: ${esc(reason)}` : ''}.\n`) +
        `Aytilgan so'zlar: ${g.used.size}\n\n` +
        (rows.length ? rows.map((r, i) => `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${esc(r.name)} — <b>${r.points}</b> ball`).join('\n') : ''),
    }).catch(() => {});
    if (rows.length) await this.o.onFinish(chatId, rows, g.startedAt).catch((e) => console.error('[zanjir finish]', e));
    return true;
  }

  stop = (chatId: number) => this.finish(chatId);
}
