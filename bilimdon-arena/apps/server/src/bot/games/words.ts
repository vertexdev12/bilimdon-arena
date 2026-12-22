import { wordPuzzles } from '../../content/words';
import { esc } from '../rounds/render';
import type { ChatGame } from './types';
import { meta } from './meta';

export const wordsGame: ChatGame = {
  slug: 'soz',
  build() {
    return {
      ...meta('soz'),
      roundMs: 30_000,
      intro: "🔤 Harflardan so'z tuzing va chatga yozing. Birinchi to'g'ri yozgan ochkoni oladi!",
      rounds: wordPuzzles(10).map((w) => ({
        kind: 'text' as const,
        prompt: `<b>${w.scrambled.map((l) => esc(l.toUpperCase())).join(' · ')}</b>`,
        answers: [w.word],
        hint: `Mavzu: ${esc(w.topic)} · ${w.letters.length} ta harf, birinchisi: ${esc(w.letters[0]!.toUpperCase())}`,
      })),
    };
  },
};
