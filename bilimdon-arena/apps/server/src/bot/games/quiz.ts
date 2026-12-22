import { DIFFICULTY_NAMES, QUIZ_CATEGORIES, parseQuizArg, pickQuizQuestions } from '../../content/quiz';
import { toChoice } from '../../content/random';
import { esc } from '../rounds/render';
import type { ChatGame } from './types';
import { meta, RecentMemory } from './meta';

const recent = new RecentMemory(400);
const LEVEL = { 1: '🟢', 2: '🟡', 3: '🔴' } as const;

export const quizGame: ChatGame = {
  slug: 'quiz',
  build({ chatId, arg }) {
    const filter = parseQuizArg(arg);
    const qs = pickQuizQuestions(10, { ...filter, exclude: recent.get(chatId) });
    recent.add(chatId, qs.map((q) => q.id));
    const mode = filter.difficulty ? DIFFICULTY_NAMES[filter.difficulty] : filter.category ? QUIZ_CATEGORIES[filter.category] : "Aralash (osondan qiyinga)";
    return {
      ...meta('quiz'),
      roundMs: 15_000,
      intro: `🎯 Rejim: <b>${esc(mode)}</b>\n<i>Boshqa rejim: /quiz oson | ortacha | qiyin | tarix | fan | sport ...</i>`,
      rounds: qs.map((q) => ({
        kind: 'choice' as const,
        prompt: `${LEVEL[q.difficulty]} <i>${esc(QUIZ_CATEGORIES[q.category])} · ${DIFFICULTY_NAMES[q.difficulty]}</i>\n\n<b>${esc(q.text)}</b>`,
        ...toChoice(q.answer, q.wrong),
        ms: q.difficulty === 3 ? 20_000 : 15_000,
      })),
    };
  },
};
