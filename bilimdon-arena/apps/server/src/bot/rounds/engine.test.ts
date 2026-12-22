import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoundEngine } from './engine';
import { rankPlayers } from './scoring';
import { revealChoiceHtml, CAPTION_LIMIT } from './render';
import type { FinishInfo, GameSpec, OutMessage, Transport } from './types';

function fakeTransport() {
  const sent: OutMessage[] = [];
  const edits: { id: number; html: string; buttons?: unknown }[] = [];
  const t: Transport = {
    send: async (_c, msg) => { sent.push(msg); return { messageId: sent.length, isPhoto: !!msg.photo }; },
    edit: async (_c, ref, msg) => { edits.push({ id: ref.messageId, ...msg }); },
  };
  return { t, sent, edits };
}

const choiceSpec = (n: number): GameSpec => ({
  slug: 'bayroq', title: 'Bayroq', emoji: '🚩', roundMs: 15_000,
  rounds: Array.from({ length: n }, (_, i) => ({ kind: 'choice' as const, prompt: `Savol ${i + 1}`, options: ['A', 'B', 'C', 'D'], correct: i % 4, photo: { url: 'https://x/y.png', fallback: '🇺🇿' } })),
});

const ali = { id: 1, first_name: 'Ali' };
const vali = { id: 2, first_name: 'Vali' };
const sardor = { id: 3, first_name: 'Sardor' };
const dataOf = (m: OutMessage, opt: number) => m.buttons!.flat()[opt]!.data;

describe('RoundEngine', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("10 raund: javoblar, natija ko'rsatish, yakuniy reyting va onFinish", async () => {
    const { t, sent, edits } = fakeTransport();
    let finished: FinishInfo | null = null;
    const e = new RoundEngine({ transport: t, introDelayMs: 1000, pauseMs: 1000, onFinish: async (i) => { finished = i; } });
    await e.start(-100, choiceSpec(10));
    expect(e.isBusy(-100)).toBe(true);
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      const q = sent[sent.length - 1]!;
      expect(q.photo?.url).toBe('https://x/y.png');
      expect(q.buttons!.flat()).toHaveLength(4);
      await vi.advanceTimersByTimeAsync(2000);
      // Ali hammasini topadi, Vali faqat juftlarni, Sardor hech birini
      expect(e.answerChoice(-100, ali, dataOf(q, i % 4))).toContain('Javobingiz: ');
      expect(e.answerChoice(-100, ali, dataOf(q, (i + 1) % 4))).toContain('allaqachon');
      e.answerChoice(-100, vali, dataOf(q, i % 2 === 0 ? i % 4 : (i + 1) % 4));
      e.answerChoice(-100, sardor, dataOf(q, (i + 2) % 4));
      await vi.advanceTimersByTimeAsync(13_000);
      const ed = edits[edits.length - 1]!;
      expect(ed.html).toContain("To'g'ri javob");
      expect(ed.html).toContain('✅ Topdi');
      expect(ed.html).toContain('❌ Adashdi');
      expect(ed.html).toContain('Sardor');
      // eski raund tugmasi endi ishlamaydi
      expect(e.answerChoice(-100, vali, dataOf(q, 0))).toContain('yakunlangan');
    }
    await vi.advanceTimersByTimeAsync(1000);
    expect(e.isBusy(-100)).toBe(false);
    const final = sent[sent.length - 1]!.html;
    expect(final).toContain('🥇 <b>Ali</b> — 10/10');
    expect(final).toContain('🥈 <b>Vali</b> — 5/10');
    expect(final).toContain("3. Sardor — 0 ta to'g'ri");
    expect(finished!.standings.map((s) => [s.userId, s.points])).toEqual([[1, 115], [2, 60], [3, 0]]);
  });

  it("so'z o'yini: birinchi to'g'ri yozgan yutadi, raund darhol yopiladi", async () => {
    const { t, sent } = fakeTransport();
    const e = new RoundEngine({ transport: t, introDelayMs: 10, pauseMs: 10 });
    await e.start(5, { slug: 'soz', title: "So'z", emoji: '🔤', roundMs: 30_000, rounds: [{ kind: 'text', prompt: 'K I T O B', answers: ["kitob"] }] });
    await vi.advanceTimersByTimeAsync(10);
    expect(await e.answerText(5, ali, 'kitab')).toBe(false);
    expect(await e.answerText(5, vali, ' KITOB ')).toBe(true);
    expect(await e.answerText(5, ali, 'kitob')).toBe(false);
    expect(sent[sent.length - 1]!.html).toContain('Birinchi topdi: <b>Vali</b>');
    await vi.advanceTimersByTimeAsync(10);
    expect(sent[sent.length - 1]!.html).toContain('🥇 <b>Vali</b>');
  });

  it("bitta chatda bir vaqtda bitta o'yin; /stop", async () => {
    const { t } = fakeTransport();
    const e = new RoundEngine({ transport: t });
    await e.start(1, choiceSpec(3));
    await expect(e.start(1, choiceSpec(3))).rejects.toThrow("o'yin ketmoqda");
    expect(e.stop(1)).toBe(true);
    expect(e.isBusy(1)).toBe(false);
  });

  it("reyting: teng ballda tezroq javob bergan yuqorida; bonus faqat to'g'ri javob bo'lsa", () => {
    const r = rankPlayers([
      { userId: 1, name: 'a', correct: 3, totalMs: 9000 },
      { userId: 2, name: 'b', correct: 3, totalMs: 4000 },
      { userId: 3, name: 'c', correct: 0, totalMs: 0 },
    ]);
    expect(r.map((x) => [x.userId, x.place, x.points])).toEqual([[2, 1, 45], [1, 2, 40], [3, 3, 0]]);
  });

  it("ko'p ishtirokchida rasm izohi 1024 belgidan oshmaydi", () => {
    const spec = choiceSpec(1);
    const answers = Array.from({ length: 300 }, (_, i) => ({ name: `Foydalanuvchi${i}`, option: i % 4, ms: 1000 + i }));
    const html = revealChoiceHtml(spec, 0, answers, CAPTION_LIMIT);
    expect(html.length).toBeLessThanOrEqual(CAPTION_LIMIT);
    expect(html).toContain('va yana');
  });
});
