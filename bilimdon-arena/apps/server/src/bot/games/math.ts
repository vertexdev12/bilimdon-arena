import { mathQuestions } from '../../content/math';
import type { ChatGame } from './types';
import { meta } from './meta';

export const mathGame: ChatGame = {
  slug: 'matematika',
  build() {
    return {
      ...meta('matematika'),
      roundMs: 10_000,
      intro: '🧮 20 ta misol, har 10 soniyada yangisi. Har misol oldingisidan qiyinroq!',
      rounds: mathQuestions(20).map((q) => ({
        kind: 'choice' as const,
        prompt: `📶 Daraja ${q.level}/20\n\n<b>${q.text}</b>`,
        options: q.options,
        correct: q.correct,
      })),
    };
  },
};
