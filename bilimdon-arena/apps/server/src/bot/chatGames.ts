/**
 * Guruh chatining O'ZIDA ishlaydigan tezkor o'yinlar dvigateli (Mini App'siz):
 *   - mc   : variantli savol (quiz, bayroq, maqol) — inline tugmalar + taymer + speed bonus
 *   - text : yozma javob (so'z o'yini) — birinchi to'g'ri yozgan yutadi
 * Holat xotirada (chatId -> o'yin). Bitta chatda bir vaqtda bitta tezkor o'yin.
 */
import { InlineKeyboard, type Api } from 'grammy';
import { normalizeUz, scoreAnswer, getGame } from '@bilimdon/shared';
import { rewardPlayer, esc } from '../modules/gameResults';
import { upsertUser } from '../modules/users';
import { db, schema } from '../db/client';

export interface McRound { kind: 'mc'; text: string; options: string[]; correct: number; explanation?: string }
export interface TextRound { kind: 'text'; text: string; answer: string; hint?: string }
export type Round = McRound | TextRound;

interface Player { name: string; points: number; correct: number }
interface ActiveGame {
  token: string;
  slug: string;
  chatId: number;
  rounds: Round[];
  index: number;
  limitMs: number;
  startedAt: number;
  roundStartedAt: number;
  roundMessageId: number | null;
  answers: Map<number, { option?: number; at: number }>;
  roundWinners: number[];
  players: Map<number, Player>;
  timer: NodeJS.Timeout | null;
}

const games = new Map<number, ActiveGame>();
export const isChatBusy = (chatId: number) => games.has(chatId);

export function stopChatGame(chatId: number) {
  const g = games.get(chatId);
  if (g?.timer) clearTimeout(g.timer);
  games.delete(chatId);
  return !!g;
}

export async function startChatGame(api: Api, chatId: number, slug: string, rounds: Round[], limitMs = 10_000) {
  if (games.has(chatId)) throw new Error('Bu chatda o\'yin allaqachon ketmoqda. To\'xtatish: /stop');
  const g: ActiveGame = {
    token: Math.random().toString(36).slice(2, 8), slug, chatId, rounds, index: -1, limitMs,
    startedAt: Date.now(), roundStartedAt: 0, roundMessageId: null, answers: new Map(), roundWinners: [], players: new Map(), timer: null,
  };
  games.set(chatId, g);
  const def = getGame(slug);
  await api.sendMessage(chatId, `${def?.emoji ?? '🎮'} <b>${def?.title ?? slug}</b> boshlanmoqda!\n${rounds.length} ta savol, har biriga ${Math.round(limitMs / 1000)} soniya. Tez javob — ko'proq ball ⚡`, { parse_mode: 'HTML' });
  g.timer = setTimeout(() => void nextRound(api, g), 1500);
}

async function nextRound(api: Api, g: ActiveGame) {
  if (games.get(g.chatId) !== g) return;
  g.index += 1;
  if (g.index >= g.rounds.length) return finishGame(api, g);
  const r = g.rounds[g.index]!;
  g.answers = new Map();
  g.roundWinners = [];
  g.roundStartedAt = Date.now();
  const header = `❓ <b>${g.index + 1}/${g.rounds.length}</b>\n`;
  if (r.kind === 'mc') {
    const kb = new InlineKeyboard();
    r.options.forEach((o, i) => { kb.text(o, `cg:${g.token}:${g.index}:${i}`); if (i % 2 === 1) kb.row(); });
    const m = await api.sendMessage(g.chatId, header + r.text, { parse_mode: 'HTML', reply_markup: kb });
    g.roundMessageId = m.message_id;
  } else {
    const m = await api.sendMessage(g.chatId, `${header}${r.text}${r.hint ? `\n<i>${r.hint}</i>` : ''}\n\n✍️ Javobni chatga yozing!`, { parse_mode: 'HTML' });
    g.roundMessageId = m.message_id;
  }
  g.timer = setTimeout(() => void revealRound(api, g), g.limitMs);
}

/** Inline tugma bosilganda (callback_data: cg:<token>:<round>:<option>) */
export async function handleChatAnswerCallback(chatId: number, from: { id: number; first_name: string; username?: string }, data: string): Promise<string> {
  const [, token, round, opt] = data.split(':');
  const g = games.get(chatId);
  if (!g || g.token !== token || Number(round) !== g.index) return '⌛ Bu savol yakunlangan';
  const r = g.rounds[g.index];
  if (r?.kind !== 'mc') return '';
  if (g.answers.has(from.id)) return 'Siz allaqachon javob berdingiz';
  const elapsed = Date.now() - g.roundStartedAt;
  if (elapsed > g.limitMs) return '⌛ Vaqt tugadi';
  g.answers.set(from.id, { option: Number(opt), at: elapsed });
  ensurePlayer(g, from);
  return '✅ Javobingiz qabul qilindi';
}

/** Matnli javob (so'z o'yini). true qaytarsa — to'g'ri topildi. */
export async function handleChatTextAnswer(api: Api, chatId: number, from: { id: number; first_name: string; username?: string }, text: string): Promise<boolean> {
  const g = games.get(chatId);
  const r = g?.rounds[g.index];
  if (!g || r?.kind !== 'text') return false;
  const elapsed = Date.now() - g.roundStartedAt;
  if (elapsed > g.limitMs || g.roundWinners.length) return false;
  if (normalizeUz(text) !== normalizeUz(r.answer)) return false;
  ensurePlayer(g, from);
  g.answers.set(from.id, { at: elapsed });
  g.roundWinners.push(from.id);
  if (g.timer) clearTimeout(g.timer);
  await revealRound(api, g);
  return true;
}

function ensurePlayer(g: ActiveGame, from: { id: number; first_name: string; username?: string }) {
  if (!g.players.has(from.id)) {
    g.players.set(from.id, { name: from.first_name, points: 0, correct: 0 });
    void upsertUser(from).catch(() => {});
  }
}

async function revealRound(api: Api, g: ActiveGame) {
  if (games.get(g.chatId) !== g) return;
  const r = g.rounds[g.index]!;
  const correctIds = r.kind === 'mc'
    ? [...g.answers.entries()].filter(([, a]) => a.option === r.correct).sort((a, b) => a[1].at - b[1].at).map(([id]) => id)
    : g.roundWinners;
  const lines: string[] = [];
  correctIds.forEach((id, rank) => {
    const a = g.answers.get(id)!;
    const pts = scoreAnswer({ correct: true, elapsedMs: a.at, limitMs: g.limitMs, rank });
    const p = g.players.get(id)!;
    p.points += pts;
    p.correct += 1;
    if (rank < 3) lines.push(`${['🥇', '🥈', '🥉'][rank]} ${esc(p.name)} — ${(a.at / 1000).toFixed(1)}s, +${pts}`);
  });
  const answerText = r.kind === 'mc' ? r.options[r.correct] : r.answer;
  const body = `✅ To'g'ri javob: <b>${esc(answerText!)}</b>${r.kind === 'mc' && r.explanation ? `\n<i>${esc(r.explanation)}</i>` : ''}\n` +
    (lines.length ? lines.join('\n') : 'Hech kim topa olmadi 🙈');
  if (r.kind === 'mc' && g.roundMessageId) {
    await api.editMessageText(g.chatId, g.roundMessageId, `❓ ${esc(r.text)}\n\n${body}`, { parse_mode: 'HTML' }).catch(() => {});
  } else {
    await api.sendMessage(g.chatId, body, { parse_mode: 'HTML' }).catch(() => {});
  }
  g.timer = setTimeout(() => void nextRound(api, g), 2500);
}

async function finishGame(api: Api, g: ActiveGame) {
  games.delete(g.chatId);
  const ranking = [...g.players.entries()].sort((a, b) => b[1].points - a[1].points);
  const def = getGame(g.slug);
  if (!ranking.length) {
    await api.sendMessage(g.chatId, `${def?.emoji ?? ''} O'yin tugadi. Hech kim qatnashmadi 😴`);
    return;
  }
  const medal = ['🥇', '🥈', '🥉'];
  const table = ranking.slice(0, 10).map(([, p], i) => `${medal[i] ?? `${i + 1}.`} ${esc(p.name)} — <b>${p.points}</b> ball (${p.correct} ta to'g'ri)`).join('\n');
  await api.sendMessage(g.chatId, `🏁 <b>${def?.title ?? 'O\'yin'}</b> yakunlandi!\n\n${table}\n\nBallar guruh reytingiga qo'shildi 📈`, { parse_mode: 'HTML' });

  // Server tomonda mukofotlash (reyting, guruhlar ligasi, tangalar, referal progress)
  await db.insert(schema.groups).values({ id: g.chatId, title: 'Guruh' }).onConflictDoNothing();
  const durationSec = Math.round((Date.now() - g.startedAt) / 1000);
  // referal: faqat kamida 1 ta to'g'ri javob bergan ishtirokchining o'yini "to'liq" hisoblanadi
  for (const [userId, p] of ranking) {
    await rewardPlayer({
      userId, points: p.points, gameSlug: g.slug, groupId: g.chatId,
      reason: p.correct > 0 ? 'normal' : 'abandoned', durationSec, refId: `chat:${g.chatId}:${g.token}`,
    }).catch((e) => console.error('rewardPlayer', e));
  }
}
