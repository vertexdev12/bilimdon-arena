/**
 * "Bolta" — daraxt kesish arkadasi. Mijoz ham, server ham SHU koddan foydalanadi:
 * mijoz o'ynaydi, server esa bosishlar ro'yxatini (vaqt + tomon) qayta o'ynab natijani tekshiradi.
 *
 * Qoidalar:
 *  - Ekranning chap/o'ng tomoni bosiladi → o'tinchi o'sha tomonga o'tib, pastki bo'lakni kesadi, daraxt pastga tushadi.
 *  - Shox pastki bo'lakda siz turgan tomonda bo'lsa — urilasiz; kesilgandan keyin tushgan shox ustingizga tushsa — ezilasiz.
 *  - Ketma-ket ikki shox hech qachon qarama-qarshi tomonda bo'lmaydi (har holatdan chiqish yo'li bor).
 *  - Vaqt chizig'i doim kamayadi (ochko oshgan sari tezroq), har kesish uni to'ldiradi.
 *  - Tuzoqlar: 🧊 muz bo'lak (2 marta urish kerak), ⚡ chaqmoq (ogohlantirishdan keyin bir tomonga uradi
 *    — o'sha tomonda bo'lsangiz vaqtning 35% i ketadi). Bonus: 🪙 oltin bo'lak (+3 ochko, ko'proq vaqt).
 */

export type BoltaSide = 'L' | 'R';
export type BoltaSegKind = 'log' | 'ice' | 'gold';
export interface BoltaSegment { branch: BoltaSide | null; kind: BoltaSegKind; hp: number }
export type BoltaDeath = 'branch' | 'squashed' | 'time';

export interface BoltaLightning { side: BoltaSide; warnAt: number; strikeAt: number }

export interface BoltaState {
  segRng: number;
  skyRng: number;
  /** 0 — eng pastki (kesiladigan) bo'lak */
  segments: BoltaSegment[];
  side: BoltaSide;
  score: number;
  chops: number;
  /** vaqt chizig'i 0..1 */
  time: number;
  /** birinchi bosishdan beri o'tgan ms */
  t: number;
  started: boolean;
  alive: boolean;
  death: BoltaDeath | null;
  lightning: BoltaLightning;
  /** oxirgi chaqmoq urgan payt va tomon (animatsiya uchun) */
  lastStrike: { at: number; side: BoltaSide; hit: boolean } | null;
}

export const BOLTA = {
  visible: 10,
  startTime: 0.6,
  chopGain: 0.075,
  goldGain: 0.2,
  iceHitGain: 0.02,
  drainBase: 0.15,
  drainPerPoint: 0.002,
  drainMax: 0.45,
  lightningFirstAt: 12_000,
  lightningWarnMs: 1_500,
  lightningPenalty: 0.35,
  iceFromScore: 15,
  goldFromScore: 5,
  /** inson bosishlari orasidagi minimal oraliq (anti-cheat) */
  minTapGapMs: 40,
  maxTaps: 6_000,
} as const;

/** mulberry32 — kichik deterministik PRNG */
function next(state: number): [number, number] {
  let a = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [a, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

function segRand(s: BoltaState) { const [n, r] = next(s.segRng); s.segRng = n; return r; }
function skyRand(s: BoltaState) { const [n, r] = next(s.skyRng); s.skyRng = n; return r; }

function genSegment(s: BoltaState): BoltaSegment {
  const prev = s.segments[s.segments.length - 1]?.branch ?? null;
  const p = Math.min(0.4 + s.score * 0.004, 0.75);
  let branch: BoltaSide | null;
  if (s.segments.length < 2) branch = null;
  else if (prev) branch = segRand(s) < 0.45 ? prev : null; // qarama-qarshi tomonga hech qachon
  else branch = segRand(s) < p ? (segRand(s) < 0.5 ? 'L' : 'R') : null;
  let kind: BoltaSegKind = 'log';
  const k = segRand(s);
  if (s.score >= BOLTA.iceFromScore && k < Math.min(0.08 + s.score * 0.0008, 0.2)) kind = 'ice';
  else if (s.score >= BOLTA.goldFromScore && k > 0.95) kind = 'gold';
  return { branch, kind, hp: kind === 'ice' ? 2 : 1 };
}

function scheduleLightning(s: BoltaState, after: number): BoltaLightning {
  const gap = Math.max(4_000, 10_000 - s.score * 40) - skyRand(s) * 3_000;
  const strikeAt = Math.round(after + gap);
  return { side: skyRand(s) < 0.5 ? 'L' : 'R', warnAt: strikeAt - BOLTA.lightningWarnMs, strikeAt };
}

export function boltaInit(seed: number): BoltaState {
  const s: BoltaState = {
    segRng: seed | 0, skyRng: (seed ^ 0x9e3779b9) | 0, segments: [], side: 'L', score: 0, chops: 0,
    time: BOLTA.startTime, t: 0, started: false, alive: true, death: null,
    lightning: { side: 'L', warnAt: BOLTA.lightningFirstAt - BOLTA.lightningWarnMs, strikeAt: BOLTA.lightningFirstAt },
    lastStrike: null,
  };
  while (s.segments.length < BOLTA.visible) s.segments.push(genSegment(s));
  s.lightning.side = skyRand(s) < 0.5 ? 'L' : 'R';
  return s;
}

export const boltaDrain = (score: number) => Math.min(BOLTA.drainBase + score * BOLTA.drainPerPoint, BOLTA.drainMax);

function drainTo(s: BoltaState, t: number) {
  if (t <= s.t) return;
  const dt = (t - s.t) / 1000;
  const rate = boltaDrain(s.score);
  if (s.time - rate * dt <= 0) {
    s.t = s.t + Math.ceil((s.time / rate) * 1000);
    s.time = 0;
    s.alive = false;
    s.death = 'time';
    return;
  }
  s.time -= rate * dt;
  s.t = t;
}

/** Vaqtni t gacha surish (vaqt chizig'i, chaqmoqlar). Mutatsiya qiladi. */
export function boltaAdvance(s: BoltaState, t: number): BoltaState {
  if (!s.started || !s.alive) return s;
  while (s.alive && s.lightning.strikeAt <= t) {
    const L = s.lightning;
    drainTo(s, L.strikeAt);
    if (!s.alive) return s;
    const hit = s.side === L.side;
    if (hit) {
      s.time -= BOLTA.lightningPenalty;
      if (s.time <= 0) { s.time = 0; s.alive = false; s.death = 'time'; }
    }
    s.lastStrike = { at: L.strikeAt, side: L.side, hit };
    s.lightning = scheduleLightning(s, L.strikeAt);
  }
  if (s.alive) drainTo(s, t);
  return s;
}

/** Bosish: t — birinchi bosishdan beri ms (birinchisi 0). Mutatsiya qiladi. */
export function boltaTap(s: BoltaState, side: BoltaSide, t: number): BoltaState {
  if (!s.alive) return s;
  if (!s.started) { s.started = true; s.t = t; }
  boltaAdvance(s, t);
  if (!s.alive) return s;
  s.side = side;
  const bottom = s.segments[0]!;
  if (bottom.branch === side) { s.alive = false; s.death = 'branch'; return s; }
  bottom.hp -= 1;
  if (bottom.hp > 0) { s.time = Math.min(1, s.time + BOLTA.iceHitGain); return s; }
  s.segments.shift();
  s.chops += 1;
  s.score += bottom.kind === 'gold' ? 3 : 1;
  s.time = Math.min(1, s.time + (bottom.kind === 'gold' ? BOLTA.goldGain : BOLTA.chopGain));
  s.segments.push(genSegment(s));
  if (s.segments[0]!.branch === side) { s.alive = false; s.death = 'squashed'; }
  return s;
}

export type BoltaTap = [t: number, side: 0 | 1];

export interface BoltaReplayResult {
  ok: boolean;
  error?: string;
  score: number;
  chops: number;
  durationMs: number;
  death: BoltaDeath | null;
}

/** Server tekshiruvi: bosishlarni qayta o'ynaydi. Oxirgi bosishdan keyin vaqt tugaguncha suriladi. */
export function boltaReplay(seed: number, taps: BoltaTap[]): BoltaReplayResult {
  const fail = (error: string): BoltaReplayResult => ({ ok: false, error, score: 0, chops: 0, durationMs: 0, death: null });
  if (taps.length > BOLTA.maxTaps) return fail("Bosishlar juda ko'p");
  const s = boltaInit(seed);
  let prev = -Infinity;
  for (const [t, side] of taps) {
    if (!Number.isFinite(t) || t < 0 || (side !== 0 && side !== 1)) return fail("Noto'g'ri ma'lumot");
    if (prev === -Infinity ? t !== 0 : t - prev < BOLTA.minTapGapMs) return fail('Bosishlar juda tez');
    prev = t;
    if (!s.alive) break; // o'limdan keyingi bosishlar e'tiborsiz
    boltaTap(s, side === 0 ? 'L' : 'R', t);
  }
  if (s.alive && s.started) boltaAdvance(s, s.t + 120_000);
  return { ok: true, score: s.score, chops: s.chops, durationMs: s.t, death: s.death };
}
