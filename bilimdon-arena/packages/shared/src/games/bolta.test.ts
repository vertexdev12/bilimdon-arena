import { describe, expect, it } from 'vitest';
import { BOLTA, boltaInit, boltaReplay, boltaTap, boltaAdvance, type BoltaSide, type BoltaState, type BoltaTap } from './bolta';

/** Xavfsiz tomon: pastki ikki bo'lakda shu tomonda shox yo'q; iloji bo'lsa ogohlantirilgan chaqmoqdan qochadi */
function safeSide(s: BoltaState, t: number): BoltaSide {
  const ok = (x: BoltaSide) => s.segments[0]!.branch !== x && (s.segments[0]!.hp > 1 || s.segments[1]!.branch !== x);
  const sides = (['L', 'R'] as const).filter(ok);
  const L = s.lightning;
  const pref = t >= L.warnAt ? sides.filter((x) => x !== L.side) : sides;
  return (pref[0] ?? sides[0])!;
}

function play(seed: number, gap: number, maxTaps: number) {
  const s = boltaInit(seed);
  const taps: BoltaTap[] = [];
  for (let i = 0, t = 0; i < maxTaps && s.alive; i++, t += gap) {
    boltaAdvance(s, t);
    if (!s.alive) break;
    const side = safeSide(s, t);
    taps.push([t, side === 'L' ? 0 : 1]);
    boltaTap(s, side, t);
  }
  return { s, taps };
}

describe('Bolta', () => {
  it("har doim kamida bitta xavfsiz tomon bor (qarama-qarshi shoxlar ketma-ket kelmaydi)", () => {
    for (let seed = 1; seed < 200; seed++) {
      const { s } = play(seed, 120, 400);
      expect(s.death, `seed ${seed}`).not.toBe('branch');
      expect(s.death, `seed ${seed}`).not.toBe('squashed');
    }
  });

  it('server qayta o\'ynashi mijoz natijasi bilan bir xil', () => {
    for (const seed of [7, 42, 2026, 99999]) {
      const { s, taps } = play(seed, 180, 300);
      const r = boltaReplay(seed, taps);
      expect(r.ok).toBe(true);
      expect(r.score).toBe(s.score);
      expect(r.chops).toBe(s.chops);
    }
  });

  it("tez o'ynasa uzoq yashaydi, sekin o'ynasa vaqt tugaydi", () => {
    const fast = play(5, 150, 2000);
    expect(fast.s.score).toBeGreaterThan(150);
    const slow = play(5, 900, 2000);
    expect(slow.s.death).toBe('time');
    expect(slow.s.score).toBeLessThan(40);
  });

  it("tuzoqlar paydo bo'ladi: muz bo'lak va chaqmoq", () => {
    const { s, taps } = play(11, 140, 1500);
    expect(s.score).toBeGreaterThan(BOLTA.iceFromScore);
    expect(taps.length).toBeGreaterThan(s.chops); // muz bo'laklar 2 marta urilgan
    expect(s.lastStrike).not.toBeNull();
  });

  it('shoxga urilish o\'ldiradi', () => {
    const s = boltaInit(3);
    s.segments[0] = { branch: 'L', kind: 'log', hp: 1 };
    boltaTap(s, 'L', 0);
    expect(s.alive).toBe(false);
    expect(s.death).toBe('branch');
  });

  it("anti-cheat: g'ayritabiiy tez bosish va noto'g'ri ma'lumot rad etiladi", () => {
    expect(boltaReplay(1, [[0, 0], [10, 1]]).ok).toBe(false);
    expect(boltaReplay(1, [[5, 0]]).ok).toBe(false);
    expect(boltaReplay(1, [[0, 0], [100, 2 as 0]]).ok).toBe(false);
    expect(boltaReplay(1, [[0, 0], [100, 1]]).ok).toBe(true);
  });
});
