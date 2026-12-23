/**
 * Turnirlar: admin yaratadi (o'yin, vaqt, Stars narxi, sovrinlar), foydalanuvchilar qo'shiladi.
 *
 * Qaysi o'yinlar:
 *  - savolli o'yinlar (viktorina, bayroq, matematika, so'z, maqol, emoji): hamma qatnashchiga bir xil
 *    savollar (turnir seed'i), botning shaxsiy chatida o'ynaladi. Ochko = to'g'ri javoblar, teng bo'lsa kim tezroq.
 *    Urinishlar: 5 tagacha (admin belgilaydi), eng yaxshi natija hisoblanadi. Pullik turnirda har urinish alohida to'lanadi.
 *  - Bolta: turnir davomidagi eng yaxshi natija (server qayta o'ynab tekshirgan).
 * Sovrinlar: tanga, Premium kunlar va Telegram Stars. Bot Stars'ni avtomatik o'tkaza olmaydi — Stars sovrinlari
 * star_prizes jadvaliga yoziladi, admin yuboradi va panelda «To'landi» deb belgilaydi.
 * Turnir bekor qilinsa, Stars bilan kirganlarga to'lov qaytariladi (refundStarPayment).
 */
import { randomInt } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Api } from 'grammy';
import { getGame } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { changeCoins } from './coins';
import { addPremiumDays } from './users';

export const TOURNAMENT_GAMES = ['quiz', 'bayroq', 'matematika', 'soz', 'maqol', 'emoji', 'bolta'] as const;
export type TournamentGame = (typeof TOURNAMENT_GAMES)[number];
export const isArcade = (slug: string) => slug === 'bolta';

export type Prize = { place: number; coins?: number; premiumDays?: number; stars?: number };
export const MAX_ATTEMPTS = 5;
type Tournament = typeof schema.tournaments.$inferSelect;

export class TournamentError extends Error { statusCode = 400; }
const fail = (m: string): never => { throw new TournamentError(m); };

export type Phase = 'upcoming' | 'running' | 'ended' | 'finished' | 'cancelled';
export function phase(t: Pick<Tournament, 'status' | 'startsAt' | 'endsAt'>, now = new Date()): Phase {
  if (t.status === 'cancelled') return 'cancelled';
  if (t.status === 'finished') return 'finished';
  if (now < t.startsAt) return 'upcoming';
  return now < t.endsAt ? 'running' : 'ended';
}

export async function createTournament(b: {
  title: string; gameSlug: string; startsAt: Date; endsAt: Date; entryFeeStars: number; prizes: Prize[];
  sponsorName?: string; sponsorUrl?: string; maxAttempts?: number;
}) {
  b.maxAttempts = Math.min(MAX_ATTEMPTS, Math.max(1, Math.round(b.maxAttempts ?? MAX_ATTEMPTS)));
  if (!(TOURNAMENT_GAMES as readonly string[]).includes(b.gameSlug)) fail("Bu o'yinda turnir o'tkazib bo'lmaydi");
  if (b.endsAt <= b.startsAt) fail('Tugash vaqti boshlanishdan keyin bo\'lishi kerak');
  if (b.endsAt.getTime() < Date.now()) fail("Tugash vaqti o'tib ketgan");
  const [t] = await db.insert(schema.tournaments).values({
    ...b, kind: b.sponsorName ? 'sponsored' : 'timed', seed: randomInt(1, 2 ** 31 - 1), prizes: b.prizes,
  }).returning();
  return t!;
}

export const getTournament = (id: number) => db.query.tournaments.findFirst({ where: eq(schema.tournaments.id, id) });
const getEntry = (tid: number, userId: number) => db.query.tournamentEntries.findFirst({
  where: and(eq(schema.tournamentEntries.tournamentId, tid), eq(schema.tournamentEntries.userId, userId)),
});

/** Ommaviy ko'rinish (seed sir — oldindan savollarni hisoblab bo'lmasin) */
type MeView = { joined: boolean; played: boolean; score: number; place: number | null; attempts: number; allowedAttempts: number };
export function publicView(t: Tournament, extra: { players: number; me?: MeView | null }) {
  const g = getGame(t.gameSlug);
  return {
    id: t.id, title: t.title, gameSlug: t.gameSlug, gameTitle: g?.title ?? t.gameSlug, emoji: g?.emoji ?? '🏆',
    startsAt: t.startsAt, endsAt: t.endsAt, phase: phase(t), entryFeeStars: t.entryFeeStars,
    prizes: t.prizes as Prize[], sponsorName: t.sponsorName, sponsorUrl: t.sponsorUrl,
    mode: isArcade(t.gameSlug) ? 'best' : 'single', maxAttempts: t.maxAttempts, ...extra,
  };
}

async function playerCounts(ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const rows = await db.select({ id: schema.tournamentEntries.tournamentId, n: sql<number>`count(*)::int` })
    .from(schema.tournamentEntries).where(inArray(schema.tournamentEntries.tournamentId, ids)).groupBy(schema.tournamentEntries.tournamentId);
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** Foydalanuvchi uchun: hozirgi va kelgusi turnirlar + yaqinda tugaganlar (7 kun) */
export async function listForUser(userId: number) {
  const ts = await db.select().from(schema.tournaments)
    .where(and(sql`${schema.tournaments.status} <> 'cancelled'`, sql`${schema.tournaments.endsAt} > now() - interval '7 days'`))
    .orderBy(asc(schema.tournaments.endsAt)).limit(30);
  const counts = await playerCounts(ts.map((t) => t.id));
  const mine = ts.length ? await db.select().from(schema.tournamentEntries)
    .where(and(eq(schema.tournamentEntries.userId, userId), inArray(schema.tournamentEntries.tournamentId, ts.map((t) => t.id)))) : [];
  const my = new Map(mine.map((e) => [e.tournamentId, e]));
  return ts.map((t) => {
    const e = my.get(t.id);
    return publicView(t, { players: counts.get(t.id) ?? 0, me: e
      ? { joined: true, played: e.played, score: e.score, place: e.place, attempts: e.attempts, allowedAttempts: e.allowedAttempts }
      : { joined: false, played: false, score: 0, place: null, attempts: 0, allowedAttempts: 0 } });
  });
}

export async function listForAdmin() {
  const ts = await db.select().from(schema.tournaments).orderBy(desc(schema.tournaments.createdAt)).limit(50);
  const counts = await playerCounts(ts.map((t) => t.id));
  const stars = ts.length ? await db.select({ id: schema.tournamentEntries.tournamentId, n: sql<number>`coalesce(sum(greatest(jsonb_array_length(${schema.tournamentEntries.chargeIds}), 1)), 0)::int` })
    .from(schema.tournamentEntries).where(and(inArray(schema.tournamentEntries.tournamentId, ts.map((t) => t.id)), isNotNull(schema.tournamentEntries.chargeId)))
    .groupBy(schema.tournamentEntries.tournamentId) : [];
  const paid = new Map(stars.map((r) => [r.id, r.n]));
  return ts.map((t) => ({ ...publicView(t, { players: counts.get(t.id) ?? 0 }), starsCollected: (paid.get(t.id) ?? 0) * t.entryFeeStars }));
}

/** Jadval: ochko kamayishi, teng bo'lsa vaqt o'sishi bo'yicha */
export async function standings(tid: number, limit = 50) {
  const rows = await db.select({ userId: schema.tournamentEntries.userId, score: schema.tournamentEntries.score, timeMs: schema.tournamentEntries.timeMs,
    played: schema.tournamentEntries.played, place: schema.tournamentEntries.place, name: schema.users.firstName })
    .from(schema.tournamentEntries).innerJoin(schema.users, eq(schema.users.id, schema.tournamentEntries.userId))
    .where(eq(schema.tournamentEntries.tournamentId, tid))
    .orderBy(desc(schema.tournamentEntries.score), asc(schema.tournamentEntries.timeMs), asc(schema.tournamentEntries.joinedAt)).limit(limit);
  return rows.map((r, i) => ({ rank: i + 1, ...r }));
}

function assertJoinable(t: Tournament | undefined): Tournament {
  if (!t) return fail('Turnir topilmadi');
  const p = phase(t);
  if (p === 'cancelled') fail('Turnir bekor qilingan');
  if (p === 'ended' || p === 'finished') fail('Turnir tugagan');
  return t;
}

/** Bepul turnirga qo'shilish. Pullik bo'lsa — avval Stars to'lovi (invoice). */
export async function joinFree(tid: number, userId: number) {
  const t = assertJoinable(await getTournament(tid));
  if (t.entryFeeStars > 0) fail(`Bu turnirga kirish ${t.entryFeeStars} ⭐`);
  // bepul turnirda barcha urinishlar darhol beriladi
  await db.insert(schema.tournamentEntries).values({ tournamentId: tid, userId, allowedAttempts: t.maxAttempts }).onConflictDoNothing();
}

// ───────── Stars bilan kirish (payments.ts shu funksiyalarni chaqiradi) ─────────
export const TOURNAMENT_SKU = /^tour_(\d+)$/;
export const tournamentSku = (id: number) => `tour_${id}`;

export async function tournamentProduct(sku: string) {
  const m = TOURNAMENT_SKU.exec(sku);
  if (!m) return null;
  const t = await getTournament(Number(m[1]));
  if (!t || t.entryFeeStars <= 0) return null;
  return { t, title: `Turnir: ${t.title}`.slice(0, 32), description: `${getGame(t.gameSlug)?.title ?? ''} turniriga kirish chiptasi`, stars: t.entryFeeStars };
}

/** pre_checkout: turnir ochiq; qatnashayotgan bo'lsa — urinishlari tugagan va limitga yetmagan (qayta urinish sotib olish) */
export async function validateTournamentPurchase(sku: string, userId: number, amount: number): Promise<string | null> {
  const p = await tournamentProduct(sku);
  if (!p) return 'Turnir topilmadi';
  const ph = phase(p.t);
  if (ph !== 'upcoming' && ph !== 'running') return 'Turnir tugagan';
  if (p.stars !== amount) return "Narx o'zgargan, qaytadan urinib ko'ring";
  const e = await getEntry(p.t.id, userId);
  if (e) {
    if (e.allowedAttempts >= p.t.maxAttempts) return `Siz ${p.t.maxAttempts} ta urinishning hammasini olgansiz`;
    if (e.attempts < e.allowedAttempts) return "Sizda hali ishlatilmagan urinish bor — avval o'ynang";
  }
  return null;
}

export async function fulfillTournamentPurchase(sku: string, userId: number, chargeId: string) {
  const p = await tournamentProduct(sku);
  if (!p) return null;
  // to'lov oynasi bekor qilishdan oldin ochilgan bo'lishi mumkin: yopilgan turnirga qatnashchi yozilmaydi (to'lov qaytariladi)
  const ph = phase(p.t);
  if (p.t.status !== 'scheduled' || (ph !== 'upcoming' && ph !== 'running')) return null;
  // birinchi to'lov — qatnashchi bo'ladi; keyingilari — +1 urinish (maksimal limitgacha)
  await db.insert(schema.tournamentEntries).values({ tournamentId: p.t.id, userId, chargeId, chargeIds: [chargeId], allowedAttempts: 1 })
    .onConflictDoUpdate({
      target: [schema.tournamentEntries.tournamentId, schema.tournamentEntries.userId],
      set: {
        allowedAttempts: sql`least(${schema.tournamentEntries.allowedAttempts} + 1, ${p.t.maxAttempts})`,
        chargeIds: sql`${schema.tournamentEntries.chargeIds} || ${JSON.stringify([chargeId])}::jsonb`,
      },
    });
  return p;
}

// ───────── O'ynash va natijalar ─────────

/**
 * Har urinish uchun savollar to'plami: 1-urinish — turnir seed'i, keyingilari — boshqa savollar
 * (aks holda qayta urinishda bir xil savollarni yodlab olib javob berish mumkin edi).
 * N-urinish hamma qatnashchi uchun bir xil — adolatli taqqoslash saqlanadi.
 */
export function attemptSeed(seed: number, attempt: number): number {
  if (attempt <= 1) return seed;
  const mixed = Math.imul(seed ^ Math.imul(attempt, 0x9e3779b1), 0x85ebca6b) >>> 0;
  return (mixed % (2 ** 31 - 2)) + 1;
}

/** Savolli turnirda urinishni boshlash: boshlangan zahoti hisoblanadi (chiqib ketib qayta boshlab bo'lmaydi) */
export async function startAttempt(tid: number, userId: number) {
  const t = await getTournament(tid);
  if (!t) return fail('Turnir topilmadi');
  const p = phase(t);
  if (p === 'upcoming') fail(`Turnir ${t.startsAt.toLocaleString('uz', { timeZone: 'Asia/Tashkent' })} da boshlanadi`);
  if (p !== 'running') fail('Turnir tugagan');
  if (isArcade(t.gameSlug)) fail('Bu turnir Mini App ichida o\'ynaladi');
  const e = await getEntry(tid, userId);
  if (!e) fail(t.entryFeeStars > 0 ? `Avval turnirga qo'shiling (${t.entryFeeStars} ⭐)` : "Avval turnirga qo'shiling");
  const [row] = await db.update(schema.tournamentEntries).set({ played: true, attempts: sql`${schema.tournamentEntries.attempts} + 1` })
    .where(and(eq(schema.tournamentEntries.tournamentId, tid), eq(schema.tournamentEntries.userId, userId),
      sql`${schema.tournamentEntries.attempts} < ${schema.tournamentEntries.allowedAttempts}`))
    .returning();
  if (!row) {
    const cur = await getEntry(tid, userId);
    if (t.entryFeeStars > 0 && cur && cur.allowedAttempts < t.maxAttempts) {
      fail(`Urinishingiz tugadi. Yana bitta urinish — ${t.entryFeeStars} ⭐ (jami ${t.maxAttempts} tagacha). Eng yaxshi natijangiz hisoblanadi.`);
    }
    fail(`Siz ${t.maxAttempts} ta urinishning hammasidan foydalandingiz. Natijalarni kuting!`);
  }
  return { ...t, attempt: row!.attempts, allowed: row!.allowedAttempts };
}

export async function recordQuizResult(tid: number, userId: number, correct: number, timeMs: number) {
  // yakunlanmagan bo'lsa yoziladi (finishEnded tugash vaqtidan keyin GRACE kutadi — oxirgi daqiqada boshlangan o'yin ulgursin)
  const t = await getTournament(tid);
  if (!t || t.status !== 'scheduled') return;
  // bir nechta urinish: eng yaxshi natija qoladi (ko'proq to'g'ri javob, teng bo'lsa tezroq)
  await db.update(schema.tournamentEntries).set({ score: correct, timeMs })
    .where(and(eq(schema.tournamentEntries.tournamentId, tid), eq(schema.tournamentEntries.userId, userId),
      sql`(${schema.tournamentEntries.score} < ${correct} or (${schema.tournamentEntries.score} = ${correct} and (${schema.tournamentEntries.timeMs} = 0 or ${schema.tournamentEntries.timeMs} > ${timeMs})))`));
}

/** Bolta natijasi: foydalanuvchi qatnashayotgan barcha ochiq Bolta turnirlarida eng yaxshi natija yangilanadi */
export async function recordArcadeScore(gameSlug: string, userId: number, score: number) {
  if (score <= 0) return;
  await db.execute(sql`
    update ${schema.tournamentEntries} e set score = ${score}, played = true
    from ${schema.tournaments} t
    where e.tournament_id = t.id and e.user_id = ${userId} and t.game_slug = ${gameSlug}
      and t.status = 'scheduled' and t.starts_at <= now() and t.ends_at > now() and e.score < ${score}`);
}

// ───────── Yakunlash va bekor qilish ─────────

/** Turnirni yakunlash: o'rinlarni yozadi, sovrinlarni beradi (idempotent), g'oliblarga xabar yuboradi */
export async function finishTournament(tid: number, api?: Api) {
  const [t] = await db.update(schema.tournaments).set({ status: 'finished', finishedAt: new Date() })
    .where(and(eq(schema.tournaments.id, tid), eq(schema.tournaments.status, 'scheduled'))).returning();
  if (!t) return null;
  const rows = (await standings(tid, 1000)).filter((r) => r.score > 0);
  const prizes = new Map((t.prizes as Prize[]).map((p) => [p.place, p]));
  const g = getGame(t.gameSlug);
  for (const r of rows) {
    await db.update(schema.tournamentEntries).set({ place: r.rank })
      .where(and(eq(schema.tournamentEntries.tournamentId, tid), eq(schema.tournamentEntries.userId, r.userId)));
    const p = prizes.get(r.rank);
    if (!p) continue;
    if (p.coins) await changeCoins({ userId: r.userId, amount: p.coins, reason: 'tournament_prize', refType: 'tournament', refId: String(tid), idempotencyKey: `tour:${tid}:${r.userId}` });
    if (p.premiumDays) await addPremiumDays(r.userId, p.premiumDays);
    if (p.stars) await db.insert(schema.starPrizes).values({ userId: r.userId, tournamentId: tid, place: r.rank, stars: p.stars }).onConflictDoNothing();
    const what = [p.coins ? `${p.coins} tanga` : '', p.premiumDays ? `${p.premiumDays} kunlik Premium` : ''].filter(Boolean).join(' va ');
    const starsNote = p.stars ? `\n⭐ <b>${p.stars} Telegram Stars</b> — admin 3 kun ichida yuboradi. Savol bo'lsa: /yordam` : '';
    await api?.sendMessage(r.userId, `🏆 Tabriklaymiz! «${t.title}» (${g?.title ?? ''}) turnirida <b>${r.rank}-o'rin</b>!` +
      (what ? `\nSovrin: <b>${what}</b> hisobingizga qo'shildi.` : '') + starsNote, { parse_mode: 'HTML' }).catch(() => {});
  }
  return { tournament: t, winners: rows.slice(0, Math.max(3, prizes.size)) };
}

/** Bekor qilish: Stars bilan kirganlarga pul qaytariladi */
export async function cancelTournament(tid: number, api?: Api) {
  const [t] = await db.update(schema.tournaments).set({ status: 'cancelled', finishedAt: new Date() })
    .where(and(eq(schema.tournaments.id, tid), eq(schema.tournaments.status, 'scheduled'))).returning();
  if (!t) fail('Turnir allaqachon yakunlangan yoki bekor qilingan');
  const paid = await db.select().from(schema.tournamentEntries).where(and(eq(schema.tournamentEntries.tournamentId, tid), isNotNull(schema.tournamentEntries.chargeId)));
  let refunded = 0, total = 0;
  for (const e of paid) {
    const charges = e.chargeIds.length ? e.chargeIds : [e.chargeId!];
    let back = 0;
    for (const ch of charges) {
      total++;
      try {
        await api?.refundStarPayment(e.userId, ch);
        await db.update(schema.payments).set({ status: 'refunded' }).where(eq(schema.payments.telegramChargeId, ch));
        refunded++; back++;
      } catch (err) {
        console.error('[tournament refund]', e.userId, (err as Error).message);
      }
    }
    if (back) await api?.sendMessage(e.userId, `«${t!.title}» turniri bekor qilindi. ${back * t!.entryFeeStars} ⭐ hisobingizga qaytarildi.`).catch(() => {});
  }
  return { refunded, paid: total };
}

/** Har daqiqada: vaqti tugaganiga 3 daqiqa bo'lgan turnirlarni yakunlaydi (oxirgi boshlangan o'yinlar ulgurishi uchun) */
export async function finishEnded(api?: Api) {
  const due = await db.select({ id: schema.tournaments.id }).from(schema.tournaments)
    .where(and(eq(schema.tournaments.status, 'scheduled'), sql`${schema.tournaments.endsAt} <= now() - interval '3 minutes'`));
  for (const { id } of due) await finishTournament(id, api).catch((e) => console.error('[tournament finish]', id, e));
}
