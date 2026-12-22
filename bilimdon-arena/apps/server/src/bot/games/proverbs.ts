import { proverbQuestions } from '../../content/proverbs';
import { esc } from '../rounds/render';
import type { ChatGame } from './types';
import { meta, ROUND_MS } from './meta';

export const proverbsGame: ChatGame = {
  slug: 'maqol',
  build({ rnd }) {
    return {
      ...meta('maqol'),
      roundMs: ROUND_MS,
      rounds: proverbQuestions(10, rnd).map((q) => ({
        kind: 'choice' as const,
        prompt: `Maqolni davom ettiring:\n\n<b>${esc(q.proverb.start)} …</b>`,
        options: q.options,
        correct: q.correct,
      })),
    };
  },
};
