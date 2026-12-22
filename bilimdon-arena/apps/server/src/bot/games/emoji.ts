import { emojiQuestions } from '../../content/emoji';
import type { ChatGame } from './types';
import { meta, ROUND_MS } from './meta';

export const emojiGame: ChatGame = {
  slug: 'emoji',
  build({ rnd }) {
    return {
      ...meta('emoji'),
      roundMs: ROUND_MS,
      rounds: emojiQuestions(10, rnd).map((q) => ({
        kind: 'choice' as const,
        prompt: `Emojilar nimani bildiradi?\n\n<b>${q.riddle.emoji}</b>`,
        options: q.options,
        correct: q.correct,
      })),
    };
  },
};
