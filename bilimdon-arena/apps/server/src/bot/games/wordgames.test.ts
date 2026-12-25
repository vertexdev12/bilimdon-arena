import { afterEach, describe, expect, it, vi } from 'vitest';
import { SozTop } from './soztop';
import { Zanjir } from './zanjir';
import { chainLetter, cleanWord, dictionary, firstLetter, isProperName } from '../../modules/wordbank';

// bazasiz: faqat ichki lug'at (admin so'zlari integratsion testda)
const isKnownWord = async (w: string) => dictionary().has(cleanWord(w));
import { KROKODIL_WORDS } from '../../content/krokodil';
import type { OutMessage, Transport } from '../rounds/types';

function fake() {
  const sent: OutMessage[] = [];
  const transport: Transport = {
    send: async (_c, m) => { sent.push(m); return { messageId: sent.length, isPhoto: false }; },
    edit: async () => {},
  };
  return { sent, transport, last: () => sent[sent.length - 1]!.html };
}
const u = (id: number) => ({ id, first_name: `U${id}` });
const tokenOf = (m: OutMessage) => m.buttons![0]![0]!.data.split(':')[1]!;
afterEach(() => vi.useRealTimers());

describe("So'z top", () => {
  it('has 1000+ words', () => expect(KROKODIL_WORDS.length).toBeGreaterThanOrEqual(1000));

  it('only the leader sees the word; a correct guess scores and passes the lead', async () => {
    vi.useFakeTimers();
    const f = fake();
    const finished: unknown[] = [];
    const g = new SozTop({ transport: f.transport, pool: async () => [{ word: "o'rmon", topic: 'Tabiat' }], roundMs: async () => 60_000, onFinish: async (_c, s) => { finished.push(s); } });
    await g.start(-1, u(1));
    const round = f.sent.find((m) => m.buttons)!;
    expect((await g.button(-1, u(2), `st:${tokenOf(round)}:see`)).text).toContain('boshlovchi emassiz');
    const seen = await g.button(-1, u(1), `st:${tokenOf(round)}:see`);
    expect(seen.alert).toBe(true);
    expect(seen.text).toContain("O'RMON");
    expect(await g.answerText(-1, u(2), 'daraxt')).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await g.answerText(-1, u(2), 'O‘rmon!')).toBe(true); // apostrof va tinish belgisi farqi
    expect(f.sent.some((m) => m.html.includes('U2') && m.html.includes('topdi'))).toBe(true);
    // endi 2-o'yinchi boshlovchi: yangi raund tugmasi unga tegishli
    const next = f.sent.filter((m) => m.buttons).pop()!;
    expect((await g.button(-1, u(2), `st:${tokenOf(next)}:see`)).alert).toBe(true);
    await g.stop(-1);
    expect(finished[0]).toEqual([{ userId: 2, name: 'U2', points: 2 }, { userId: 1, name: 'U1', points: 1 }]);
  });

  it('no points when guessed instantly (collusion)', async () => {
    const f = fake();
    const finished: unknown[] = [];
    const g = new SozTop({ transport: f.transport, pool: async () => [{ word: 'olma', topic: 'T' }], roundMs: async () => 60_000, onFinish: async (_c, s) => { finished.push(s); } });
    await g.start(-1, u(1));
    const round = f.sent.find((m) => m.buttons)!;
    await g.button(-1, u(1), `st:${tokenOf(round)}:see`);
    expect(await g.answerText(-1, u(2), 'olma')).toBe(true);
    expect(f.sent.some((m) => m.html.includes('ball berilmadi'))).toBe(true);
    await g.stop(-1);
    expect(finished[0] ?? []).toEqual([]);
  });

  it('leader saying the word replaces it; timeout offers the lead to anyone', async () => {
    vi.useFakeTimers();
    const f = fake();
    let n = 0;
    const g = new SozTop({ transport: f.transport, pool: async () => [{ word: `soz${n++ % 2 ? 'a' : 'b'}`, topic: 'T' }], roundMs: async () => 1000, onFinish: async () => {}, claimMs: 1000, random: () => 0 });
    await g.start(-1, u(1));
    expect(await g.answerText(-1, u(1), 'bu sozb deb yozdim')).toBe(true);
    expect(f.last()).toContain("so'zni aytish mumkin emas");
    await vi.advanceTimersByTimeAsync(1000);
    const claim = f.sent[f.sent.length - 1]!;
    expect(claim.html).toContain('Vaqt tugadi');
    expect((await g.button(-1, u(3), `st:${tokenOf(claim)}:claim`)).text).toContain('boshlovchisiz');
    expect(f.last()).toContain('U3');
    // hech kim boshlovchi bo'lmasa — o'yin tugaydi
    await vi.advanceTimersByTimeAsync(1000); // raund tugadi -> claim
    await vi.advanceTimersByTimeAsync(1000); // claim 1
    await vi.advanceTimersByTimeAsync(1000); // claim 2 -> yakun
    expect(g.isOpen(-1)).toBe(false);
  });
});

describe("So'z zanjiri", () => {
  it('dictionary is loaded and letters follow Uzbek digraphs', async () => {
    expect(dictionary().size).toBeGreaterThan(25_000);
    expect(await isKnownWord('Olma')).toBe(true);
    expect(await isKnownWord('qwzx')).toBe(false);
    expect(firstLetter("o'rik")).toBe("o'");
    expect(firstLetter('shamol')).toBe('sh');
    expect(chainLetter('qarg‘a')).toBe('a');
    expect(chainLetter('qush')).toBe('sh');
    expect(chainLetter("tog'")).toBe("g'");
    expect(chainLetter('ming')).toBe('g'); // ng bilan so'z boshlanmaydi
  });

  it("kengaytirilgan lug'at: umumiy so'zlar, ismlar, joy nomlari, kirill yozuvi", async () => {
    expect(dictionary().size).toBeGreaterThan(100_000);
    for (const w of ['kitob', "do'kon", 'velosiped', 'dilnoza', 'nodira', 'sardor', 'toshkent', "farg'ona", 'samarqand', 'Aziza', 'Oʻrik', 'G‘isht']) {
      expect(await isKnownWord(w), w).toBe(true);
    }
    expect(isProperName('Dilnoza')).toBe(true);
    expect(isProperName('kitob')).toBe(false);
    // kirillcha yozsa ham
    expect(cleanWord('Ўрик')).toBe("o'rik");
    expect(cleanWord('ғишт')).toBe("g'isht");
    expect(cleanWord('Шаҳар')).toBe('shahar');
    expect(cleanWord('Ер')).toBe('yer');
    expect(cleanWord('лекин')).toBe('lekin');
    expect(cleanWord("маъно")).toBe("ma'no");
    expect(await isKnownWord('Китоб')).toBe(true);
    expect(firstLetter('Чой')).toBe('ch');
  });

  it("noma'lum so'z adminga yuboriladi, takror so'z qabul qilinmaydi (kirillcha bo'lsa ham)", async () => {
    const f = fake();
    const misses: string[] = [];
    const g = new Zanjir({
      transport: f.transport, isKnownWord, isProperName, starterWord: () => 'olma', onUnknownWord: (_c, w) => misses.push(w),
      timing: async () => ({ turnMs: 20_000, joinMs: 30_000 }), onFinish: async () => {},
    });
    await g.start(-1, u(1));
    const t = tokenOf(f.sent[0]!);
    await g.button(-1, u(2), `zj:${t}:join`);
    await g.button(-1, u(1), `zj:${t}:go`);
    await g.answerText(-1, u(1), 'abrakadabraxon');
    expect(f.last()).toContain('adminga yuborildi');
    expect(misses).toEqual(['abrakadabraxon']);
    await g.answerText(-1, u(1), 'Aziza'); // ism
    expect(f.sent[f.sent.length - 2]!.html).toContain('ism/joy nomi');
    await g.answerText(-1, u(2), 'Азиза'); // o'sha so'z kirillchada — takror
    expect(f.last()).toContain('allaqachon aytilgan');
    await g.finish(-1);
  });

  it('turns, validation, elimination on timeout and a single winner', async () => {
    vi.useFakeTimers();
    const f = fake();
    let result: { userId: number; points: number }[] = [];
    const g = new Zanjir({
      transport: f.transport, isKnownWord, starterWord: () => 'olma',
      timing: async () => ({ turnMs: 20_000, joinMs: 30_000 }), onFinish: async (_c, s) => { result = s; },
    });
    await g.start(-1, u(1));
    const join = f.sent[0]!;
    const t = tokenOf(join);
    expect((await g.button(-1, u(2), `zj:${t}:join`)).text).toContain("Qo'shildingiz");
    expect((await g.button(-1, u(3), `zj:${t}:join`)).text).toContain("Qo'shildingiz");
    expect((await g.button(-1, u(2), `zj:${t}:go`)).text).toContain('boshlagan odam');
    await g.button(-1, u(1), `zj:${t}:go`);
    expect(f.last()).toContain('U1');
    expect(f.last()).toContain('«A»');
    expect(await g.answerText(-1, u(2), 'anor')).toBe(false); // navbat 1-da
    await g.answerText(-1, u(1), 'ikki soz');
    expect(f.last()).toContain("bitta so'z");
    await g.answerText(-1, u(1), 'nok');
    expect(f.last()).toContain('«A» harfi');
    await g.answerText(-1, u(1), 'olma');
    expect(f.last()).toContain('«A» harfi');
    await g.answerText(-1, u(1), 'anor');
    expect(f.sent[f.sent.length - 2]!.html).toContain('anor');
    expect(f.last()).toContain('U2');
    expect(f.last()).toContain('«R»');
    // 2-o'yinchi javob bermaydi -> chiqadi, «R» 3-o'yinchiga
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.sent[f.sent.length - 2]!.html).toContain("o'yindan chiqdi");
    expect(f.last()).toContain('U3');
    expect(f.last()).toContain('«R»');
    await g.answerText(-1, u(3), 'anor');
    expect(f.last()).toContain('«R»'); // anor «A» bilan boshlanadi
    await g.answerText(-1, u(3), 'rasm');
    expect(f.last()).toContain('U1');
    await vi.advanceTimersByTimeAsync(20_000); // 1 chiqadi -> 3 g'olib
    expect(g.isOpen(-1)).toBe(false);
    expect(f.last()).toContain("G'olib");
    expect(result).toEqual([{ userId: 3, name: 'U3', points: 6 }, { userId: 1, name: 'U1', points: 1 }]);
  });

  it('needs at least two players', async () => {
    vi.useFakeTimers();
    const f = fake();
    const g = new Zanjir({ transport: f.transport, isKnownWord, starterWord: () => 'olma', timing: async () => ({ turnMs: 20_000, joinMs: 30_000 }), onFinish: async () => {} });
    await g.start(-1, u(1));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(f.last()).toContain('kamida 2');
    expect(g.isOpen(-1)).toBe(false);
  });
});
