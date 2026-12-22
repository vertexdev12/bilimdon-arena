/** Raund xabarlari matni (sof funksiyalar — test qilish oson) */
import type { Button, ChoiceRound, GameSpec, Round, Standing } from './types';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const CAPTION_LIMIT = 1024;
export const TEXT_LIMIT = 4096;
const MEDALS = ['🥇', '🥈', '🥉'];
const sec = (ms: number) => (ms / 1000).toFixed(1);

export const roundMs = (spec: GameSpec, r: Round) => r.ms ?? spec.roundMs;

export function headerHtml(spec: GameSpec, index: number) {
  return `${spec.emoji} <b>${esc(spec.title)}</b> · ${index + 1}/${spec.rounds.length}`;
}

export function introHtml(spec: GameSpec) {
  return `${spec.emoji} <b>${esc(spec.title)}</b> boshlanmoqda!\n\n` +
    `📋 ${spec.rounds.length} ta savol, har biriga ${Math.round(spec.roundMs / 1000)} soniya — tez bo'ling!\n` +
    (spec.intro ? `${spec.intro}\n` : '') +
    `🏆 Ko'p topgan yutadi, teng bo'lsa — tezroq javob bergan.\nNatijalar har savol vaqti tugaganda ko'rinadi.`;
}

export function roundHtml(spec: GameSpec, index: number) {
  const r = spec.rounds[index]!;
  const head = `${headerHtml(spec, index)}  ⏱ ${Math.round(roundMs(spec, r) / 1000)} s\n\n${r.prompt}`;
  if (r.kind === 'choice') return head;
  return `${head}${r.hint ? `\n<i>${r.hint}</i>` : ''}\n\n✍️ Javobni chatga yozing!`;
}

/** Variant tugmalari: 2×2 (uzun matnlar — har biri alohida qatorda) */
export function choiceButtons(r: ChoiceRound, data: (i: number) => string, label: (i: number) => string = (i) => r.options[i]!): Button[][] {
  const long = r.options.some((o) => o.length > 18);
  const rows: Button[][] = [];
  r.options.forEach((_, i) => {
    if (long || i % 2 === 0) rows.push([]);
    rows[rows.length - 1]!.push({ text: label(i), data: data(i) });
  });
  return rows;
}

export interface ChoiceAnswer { name: string; option: number; ms: number }

/** Ro'yxatni limitga sig'dirish: sig'maganlar "… va yana N kishi" */
function fitList(title: string, items: string[], budget: number): string {
  if (!items.length) return '';
  let out = `${title} (${items.length}): `;
  let shown = 0;
  for (const it of items) {
    const add = (shown ? ', ' : '') + it;
    const rest = items.length - shown - 1;
    const tail = rest > 0 ? ` … va yana ${rest}` : '';
    if (out.length + add.length + tail.length > budget) break;
    out += add;
    shown++;
  }
  if (shown < items.length) out += `${shown ? ' ' : ''}… va yana ${items.length - shown} kishi`;
  return out;
}

export function revealChoiceHtml(spec: GameSpec, index: number, answers: ChoiceAnswer[], limit: number) {
  const r = spec.rounds[index] as ChoiceRound;
  let html = `${headerHtml(spec, index)}\n\n${r.prompt}\n\n✅ To'g'ri javob: <b>${esc(r.options[r.correct]!)}</b>`;
  if (r.explanation) html += `\n<i>${esc(r.explanation)}</i>`;
  const right = answers.filter((a) => a.option === r.correct).sort((a, b) => a.ms - b.ms);
  const wrong = answers.filter((a) => a.option !== r.correct);
  if (!answers.length) return `${html}\n\n😶 Hech kim javob bermadi`;
  const budget = Math.max(60, limit - html.length - 10);
  const rightTxt = right.length ? fitList('✅ Topdi', right.map((a) => `${esc(a.name)} ${sec(a.ms)}s`), Math.floor(budget * (wrong.length ? 0.6 : 1))) : '✅ Hech kim topa olmadi 🙈';
  const wrongTxt = fitList('❌ Adashdi', wrong.map((a) => `${esc(a.name)} (${esc(r.options[a.option]!)})`), budget - rightTxt.length);
  return `${html}\n\n${rightTxt}${wrongTxt ? `\n${wrongTxt}` : ''}`;
}

/** Natijadan keyingi tugmalar: ✅/❌ belgisi va har variantni nechta kishi tanlagani */
export function revealButtons(r: ChoiceRound, answers: ChoiceAnswer[]): Button[][] {
  const count = (i: number) => answers.filter((a) => a.option === i).length;
  return choiceButtons(r, () => 'q:x', (i) => {
    const mark = i === r.correct ? '✅ ' : count(i) ? '❌ ' : '';
    return `${mark}${r.options[i]} · ${count(i)}`;
  });
}

export function revealTextHtml(spec: GameSpec, index: number, winner: { name: string; ms: number } | null) {
  const r = spec.rounds[index]!;
  const answer = r.kind === 'text' ? r.answers[0]! : '';
  return `${headerHtml(spec, index)}\n✅ Javob: <b>${esc(answer.toUpperCase())}</b>\n` +
    (winner ? `🏅 Birinchi topdi: <b>${esc(winner.name)}</b> — ${sec(winner.ms)}s` : '⌛ Vaqt tugadi, hech kim topmadi');
}

export function finalHtml(spec: GameSpec, standings: Standing[]) {
  if (!standings.length) return `${spec.emoji} <b>${esc(spec.title)}</b> tugadi. Hech kim qatnashmadi 😴`;
  const n = spec.rounds.length;
  const podium = standings.slice(0, 3).filter((s) => s.correct > 0)
    .map((s, i) => `${MEDALS[i]} <b>${esc(s.name)}</b> — ${s.correct}/${n} to'g'ri · +${s.points} ball`);
  const rest = standings.slice(podium.length, 40).map((s) => `${s.place}. ${esc(s.name)} — ${s.correct} ta to'g'ri · +${s.points}`);
  const more = standings.length > 40 ? `\n… va yana ${standings.length - 40} ishtirokchi` : '';
  return `🏁 <b>${esc(spec.title)}</b> yakunlandi!\n\n` +
    (podium.length ? `${podium.join('\n')}\n` : "Hech kim to'g'ri javob topa olmadi 🙈\n") +
    (rest.length ? `\n📋 <b>Reyting</b>\n${rest.join('\n')}${more}\n` : '') +
    `\n📈 Ballar umumiy va guruh reytingiga qo'shildi.`;
}
