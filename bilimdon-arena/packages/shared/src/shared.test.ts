import { describe, expect, it } from 'vitest';
import {
  DAILY_WORDS, scoreGuess, splitUzLetters, normalizeUz, xoInitial, xoMove, scoreAnswer,
  applyGameToProgress, isReferralQualified, parseStartParam, encodeStartParam, findGameByCommand, GAMES,
} from './index';

describe('text', () => {
  it("apostrof variantlarini birlashtiradi", () => {
    expect(normalizeUz('Oʻzbekiston')).toBe("o'zbekiston");
    expect(normalizeUz('G’olib')).toBe("g'olib");
  });
  it("digraflarni bitta harf deb sanaydi", () => {
    expect(splitUzLetters("o'rmon")).toEqual(["o'", 'r', 'm', 'o', 'n']);
    expect(splitUzLetters('shamol')).toHaveLength(5);
  });
});

describe('wordle', () => {
  it('barcha kunlik so\'zlar 5 harfli', () => {
    for (const w of DAILY_WORDS) expect(splitUzLetters(w), w).toHaveLength(5);
  });
  it('takrorlanuvchi harflarni to\'g\'ri baholaydi', () => {
    expect(scoreGuess('kitob', 'kitob')).toEqual(Array(5).fill('correct'));
    expect(scoreGuess('qalam', 'aaaaa')).toEqual(['absent', 'correct', 'absent', 'correct', 'absent']);
  });
});

describe('xo', () => {
  it("g'olibni aniqlaydi", () => {
    let s = xoInitial();
    for (const [c, m] of [[0, 'X'], [3, 'O'], [1, 'X'], [4, 'O'], [2, 'X']] as const) s = xoMove(s, c, m);
    expect(s.winner).toBe('X');
    expect(s.line).toEqual([0, 1, 2]);
  });
  it('navbatsiz yurishni rad etadi', () => {
    expect(() => xoMove(xoInitial(), 0, 'O')).toThrow();
  });
});

describe('scoring', () => {
  it('tez javob ko\'proq ball oladi', () => {
    const fast = scoreAnswer({ correct: true, elapsedMs: 1000, limitMs: 10000, rank: 0 });
    const slow = scoreAnswer({ correct: true, elapsedMs: 9000, limitMs: 10000, rank: 3 });
    expect(fast).toBeGreaterThan(slow);
    expect(scoreAnswer({ correct: false, elapsedMs: 1, limitMs: 10000, rank: 0 })).toBe(0);
  });
});

describe('referral anti-cheat', () => {
  it('taslim va timeout hisoblanmaydi', () => {
    let p = { qualifiedGames: 0, playSeconds: 0 };
    p = applyGameToProgress(p, 'resign', 300);
    p = applyGameToProgress(p, 'timeout', 300);
    p = applyGameToProgress(p, 'normal', 5); // juda qisqa
    expect(p.qualifiedGames).toBe(0);
  });
  it('3 o\'yin + 3 daqiqadan keyin qualifikatsiya', () => {
    let p = { qualifiedGames: 0, playSeconds: 0 };
    p = applyGameToProgress(p, 'normal', 50);
    p = applyGameToProgress(p, 'normal', 50);
    p = applyGameToProgress(p, 'normal', 50);
    expect(isReferralQualified(p)).toBe(false); // 150 s < 180 s
    p = applyGameToProgress(p, 'normal', 40);
    expect(isReferralQualified(p)).toBe(true);
  });
});

describe('start_param', () => {
  it('round-trip', () => {
    for (const p of [{ kind: 'session', sessionId: 'aB3_x-9' }, { kind: 'referral', referrerId: 123 }, { kind: 'daily' }] as const) {
      expect(parseStartParam(encodeStartParam(p))).toEqual(p);
    }
    expect(parseStartParam('s_<script>')).toEqual({ kind: 'none' });
  });
});

describe('registry', () => {
  it('buyruqlar Telegram formatiga mos', () => {
    for (const g of GAMES) for (const c of g.commands) expect(c).toMatch(/^[a-z0-9_]{1,32}$/);
    expect(findGameByCommand('soz_oyini')?.slug).toBe('soz');
  });
});
