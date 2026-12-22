import { emojiQuestions } from '../../content/emoji';
import type { ChatGame } from './types';
import { meta } from './meta';

export const emojiGame: ChatGame = {
  slug: 'emoji',
  build() {
    return {
      ...meta('emoji'),
      roundMs: 15_000,
      rounds: emojiQuestions(10).map((q) => ({
        kind: 'choice' as const,
        prompt: `Emojilar nimani bildiradi?\n\n<b>${q.riddle.emoji}</b>`,
        options: q.options,
        correct: q.correct,
      })),
    };
  },
};
