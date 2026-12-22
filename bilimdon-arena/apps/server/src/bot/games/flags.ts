import { flagQuestions } from '../../content/flags';
import type { ChatGame } from './types';
import { meta, RecentMemory, ROUND_MS } from './meta';

const recent = new RecentMemory(120);

export const flagsGame: ChatGame = {
  slug: 'bayroq',
  build({ chatId, rnd }) {
    const qs = flagQuestions(10, rnd, rnd ? undefined : recent.get(chatId));
    if (!rnd) recent.add(chatId, qs.map((q) => q.country.code));
    return {
      ...meta('bayroq'),
      roundMs: ROUND_MS,
      intro: "🚩 Bayroqqa qarab davlatni toping. Variantlar ichida o'xshash bayroqlar bor — diqqat qiling!",
      rounds: qs.map((q) => ({
        kind: 'choice' as const,
        prompt: "Bu qaysi davlatning bayrog'i?",
        options: q.options,
        correct: q.correct,
        photo: { url: q.imageUrl, fallback: `<b>${q.country.emoji}</b>` },
        explanation: q.country.capital ? `Poytaxti: ${q.country.capital}` : undefined,
      })),
    };
  },
};
