import { describe, expect, it } from 'vitest';
import { parseStartParam, encodeStartParam } from '@bilimdon/shared';
import { seeded } from '../../content/random';
import { CHAT_GAMES } from '.';

describe('turnir: bir xil seed — bir xil savollar', () => {
  for (const g of CHAT_GAMES.filter((x) => x.slug !== 'ugc')) {
    it(g.slug, async () => {
      const a = await g.build({ chatId: 1, arg: '', rnd: seeded(12345) });
      const b = await g.build({ chatId: 2, arg: '', rnd: seeded(12345) });
      const c = await g.build({ chatId: 1, arg: '', rnd: seeded(999) });
      expect(b.rounds).toEqual(a.rounds);
      expect(c.rounds).not.toEqual(a.rounds);
    });
  }
  it('start_param t_<id>', () => {
    expect(encodeStartParam({ kind: 'tournament', id: 42 })).toBe('t_42');
    expect(parseStartParam('t_42')).toEqual({ kind: 'tournament', id: 42 });
    expect(parseStartParam('t_abc')).toEqual({ kind: 'none' });
  });
});
