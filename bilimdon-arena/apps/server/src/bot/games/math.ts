import { mathQuestions } from '../../content/math';
import type { ChatGame } from './types';
import { meta, ROUND_MS } from './meta';

export const mathGame: ChatGame = {
  slug: 'matematika',
  build({ rnd }) {
    return {
      ...meta('matematika'),
      roundMs: ROUND_MS,
      intro: '🧮 20 ta misol, har biri oldingisidan qiyinroq!',
      rounds: mathQuestions(20, rnd).map((q) => ({
        kind: 'choice' as const,
        prompt: `📶 Daraja ${q.level}/20\n\n<b>${q.text}</b>`,
        options: q.options,
        correct: q.correct,
      })),
    };
  },
};
