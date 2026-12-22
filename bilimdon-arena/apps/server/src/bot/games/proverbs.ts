import { proverbQuestions } from '../../content/proverbs';
import { esc } from '../rounds/render';
import type { ChatGame } from './types';
import { meta } from './meta';

export const proverbsGame: ChatGame = {
  slug: 'maqol',
  build() {
    return {
      ...meta('maqol'),
      roundMs: 15_000,
      rounds: proverbQuestions(10).map((q) => ({
        kind: 'choice' as const,
        prompt: `Maqolni davom ettiring:\n\n<b>${esc(q.proverb.start)} …</b>`,
        options: q.options,
        correct: q.correct,
      })),
    };
  },
};
