import { describe, expect, it, vi } from 'vitest';
import { QuizVote, VOTE_OPTIONS } from './quizVote';
import type { OutMessage, Transport } from '../rounds/types';

function fake() {
  const sent: OutMessage[] = [];
  const edits: string[] = [];
  const transport: Transport = {
    send: async (_c, m) => { sent.push(m); return { messageId: sent.length, isPhoto: false }; },
    edit: async (_c, _r, m) => { edits.push(m.html); },
  };
  return { sent, edits, transport };
}
const u = (id: number) => ({ id, first_name: `U${id}` });

describe('QuizVote', () => {
  it('offers difficulty, 10 topics and mixed, grouped in rows', async () => {
    const f = fake();
    const v = new QuizVote({ transport: f.transport, onChosen: async () => {} });
    await v.start(-1, false);
    const rows = f.sent[0]!.buttons!;
    expect(rows[0]!.map((b) => b.text)).toEqual(['🟢 Oson', "🟡 O'rtacha", '🔴 Qiyin']);
    expect(rows.flat()).toHaveLength(VOTE_OPTIONS.length);
    expect(rows.every((r) => r.length <= 3)).toBe(true);
    v.cancel(-1);
  });

  it('majority wins after the timer; one vote per person (can change); chat stays busy until started', async () => {
    vi.useFakeTimers();
    const f = fake();
    const chosen: string[] = [];
    let busyDuringStart = false;
    const v = new QuizVote({ transport: f.transport, voteMs: 1000, onChosen: async (chatId, arg) => { busyDuringStart = v.isOpen(chatId); chosen.push(arg); } });
    await v.start(-5, false);
    const tok = (k: string) => f.sent[0]!.buttons!.flat().find((b) => b.data.endsWith(`:${k}`))!.data;
    expect(await v.vote(-5, u(1), tok('sport'))).toContain('Sport');
    await v.vote(-5, u(2), tok('tarix'));
    await v.vote(-5, u(3), tok('tarix'));
    await v.vote(-5, u(1), tok('tarix')); // ovozini o'zgartirdi
    expect(v.isOpen(-5)).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(chosen).toEqual(['tarix']);
    expect(busyDuringStart).toBe(true);
    expect(v.isOpen(-5)).toBe(false);
    expect(f.edits.at(-1)).toContain('Jahon tarixi — 3');
    expect(await v.vote(-5, u(4), tok('sport'))).toContain('yakunlangan');
    vi.useRealTimers();
  });

  it('no votes → mixed; private chat starts on first tap', async () => {
    expect(QuizVote.winner([]).key).toBe('mix');
    const f = fake();
    const chosen: string[] = [];
    const v = new QuizVote({ transport: f.transport, onChosen: async (_c, a) => { chosen.push(a); } });
    await v.start(77, true);
    const data = f.sent[0]!.buttons![0]![2]!.data;
    await v.vote(77, u(77), data);
    expect(chosen).toEqual(['qiyin']);
    expect(v.isOpen(77)).toBe(false);
  });
});
