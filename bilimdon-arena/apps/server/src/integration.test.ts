/**
 * Integratsion test: haqiqiy Postgres (PGlite, xotirada) + migratsiyalar + seed.
 * Tekshiriladi: referal anti-cheat, Stars to'lovining idempotentligi, balans, real-time X-O sessiyasi.
 */
import { beforeAll, describe, expect, it } from 'vitest';

process.env.DATABASE_URL = 'pglite://memory';
process.env.BOT_TOKEN = '';

let m: Awaited<ReturnType<typeof load>>;
async function load() {
  const { runMigrations } = await import('./db/migrate');
  const { seedIfEmpty } = await import('./db/seed');
  await runMigrations();
  await seedIfEmpty();
  return {
    db: await import('./db/client'),
    users: await import('./modules/users'),
    referral: await import('./modules/referral'),
    coins: await import('./modules/coins'),
    payments: await import('./modules/payments'),
    sessions: await import('./modules/sessions'),
    rooms: await import('./realtime/rooms'),
    lb: await import('./modules/leaderboard'),
    tour: await import('./modules/tournaments'),
    words: await import('./modules/wordbank'),
  };
}

beforeAll(async () => { m = await load(); }, 30_000);

describe('integratsiya', () => {
  it('referal: taslim/timeout hisoblanmaydi, 3 o\'yin + 3 daqiqadan keyin bonus', async () => {
    await m.users.upsertUser({ id: 1, first_name: 'Referrer' });
    const { created } = await m.users.upsertUser({ id: 2, first_name: 'Dost' });
    expect((await m.referral.registerReferral(1, 2, created)).ok).toBe(true);
    expect((await m.referral.registerReferral(2, 2, true)).ok).toBe(false); // o'zini

    await m.referral.onGameFinishedForReferral(2, 'resign', 300);
    await m.referral.onGameFinishedForReferral(2, 'timeout', 300);
    await m.referral.onGameFinishedForReferral(2, 'normal', 60);
    await m.referral.onGameFinishedForReferral(2, 'normal', 60);
    expect((await m.users.getUser(1))!.coins).toBe(0);
    const r = await m.referral.onGameFinishedForReferral(2, 'normal', 70);
    expect(r?.qualified).toBe(true);
    expect((await m.users.getUser(1))!.coins).toBe(100);
    // takror chaqiruv qayta bonus bermaydi
    await m.referral.onGameFinishedForReferral(2, 'normal', 70);
    expect((await m.users.getUser(1))!.coins).toBe(100);
  });

  it('Stars to\'lovi idempotent va balans manfiy bo\'lmaydi', async () => {
    await m.users.upsertUser({ id: 3, first_name: 'Xaridor' });
    const sp = { currency: 'XTR', total_amount: 50, invoice_payload: 'coins_500:3', telegram_payment_charge_id: 'ch_1', provider_payment_charge_id: '' };
    expect(await m.payments.validatePreCheckout(sp.invoice_payload, 50, 'XTR', 3)).toBeNull();
    expect(await m.payments.validatePreCheckout(sp.invoice_payload, 1, 'XTR', 3)).toMatch(/Narx/);
    await m.payments.fulfillPayment(3, sp as never);
    const again = await m.payments.fulfillPayment(3, sp as never);
    expect(again.duplicate).toBe(true);
    expect((await m.users.getUser(3))!.coins).toBe(500);
    await expect(m.coins.changeCoins({ userId: 3, amount: -1000, reason: 'purchase' })).rejects.toThrow(/yetarli/);
    expect((await m.users.getUser(3))!.coins).toBe(500);
  });

  it('X-O sessiyasi: guruhdan chaqiruv, server avtoritativ, natija reytingga yoziladi', async () => {
    await m.users.upsertUser({ id: 10, first_name: 'Ali' });
    await m.users.upsertUser({ id: 11, first_name: 'Vali' });
    await m.db.db.insert(m.db.schema.groups).values({ id: -100500, title: 'Test guruh' });
    const id = await m.sessions.createSession({ gameSlug: 'xo', creatorId: 10, chatId: -100500 });
    const sent: string[] = [];
    const ws = { readyState: 1, send: (s: string) => sent.push(s) } as never;
    const a = { ws, userId: 10, name: 'Ali' };
    const b = { ws, userId: 11, name: 'Vali' };
    const started: unknown[] = [];
    m.rooms.rooms.onMatchStarted = async (info) => { started.push(info); };
    await m.users.upsertUser({ id: 12, first_name: 'Sardor' });
    await m.rooms.rooms.join(b, id); // yaratuvchi (Ali) allaqachon 1-o'rinda — Vali raqib bo'ladi
    await m.rooms.rooms.join({ ws, userId: 12, name: 'Sardor' }, id); // uchinchisi — kuzatuvchi
    await m.rooms.rooms.join(a, id);
    expect(started).toHaveLength(1);
    expect((started[0] as { players: { userId: number }[] }).players.map((p) => p.userId)).toEqual([10, 11]);
    await expect(m.rooms.rooms.move(12, id, { cell: 0 })).rejects.toThrow(/kuzatuvchi/);
    await expect(m.rooms.rooms.move(11, id, { cell: 0 })).rejects.toThrow(/navbat/);
    for (const [u, c] of [[10, 0], [11, 3], [10, 1], [11, 4], [10, 2]] as const) await m.rooms.rooms.move(u, id, { cell: c });
    const s = await m.sessions.getSession(id);
    expect(s?.status).toBe('finished');
    expect(s?.winnerUserId).toBe(10);
    const league = await m.lb.top({ scope: 'group_league' });
    expect(league[0]?.id).toBe(-100500);
    const last = JSON.parse(sent.at(-1)!);
    expect(last.session.result.winnerUserId).toBe(10);
  });

  it('guruh: bitta duel guruhni band qiladi, /stop bo\'shatadi; guruh va umumiy reyting', async () => {
    const { db } = m.db;
    await db.insert(m.db.schema.groups).values({ id: -500, title: 'Test guruh' }).onConflictDoNothing();
    for (const id of [501, 502, 503]) await m.users.upsertUser({ id, first_name: `G${id}` });
    expect(await m.sessions.openSessionForChat(-500)).toBeNull();
    await m.sessions.createSession({ gameSlug: 'xo', creatorId: 501, chatId: -500 });
    expect((await m.sessions.openSessionForChat(-500))?.status).toBe('waiting');
    expect(await m.sessions.openSessionForChat(-501)).toBeNull(); // boshqa guruh band emas
    expect(await m.sessions.cancelWaitingForChat(-500)).toBe(1);
    expect(await m.sessions.openSessionForChat(-500)).toBeNull();

    await m.lb.addPoints({ userId: 501, points: 40, gameSlug: 'quiz', groupId: -500 });
    await m.lb.addPoints({ userId: 502, points: 70, gameSlug: 'bayroq', groupId: -500 });
    await m.lb.addPoints({ userId: 501, points: 45, gameSlug: 'matematika', groupId: -500 });
    await m.lb.addPoints({ userId: 503, points: 500, gameSlug: 'quiz', groupId: null }); // boshqa joyda
    const g = await m.lb.groupAllTime(-500);
    expect(g.map((r) => [r.id, r.score, r.games])).toEqual([[501, 85, 2], [502, 70, 1]]);
    const top = await m.lb.top({ scope: 'global' });
    expect(top[0]?.id).toBe(503);
    expect((await m.lb.globalRank(503))?.rank).toBe(1);
    expect(await m.lb.globalRank(999_999)).toBeNull();
  });

  it('turnir: Stars bilan kirish, bitta urinish, jadval, sovrinlar; bekor qilish', async () => {
    const { tour, payments, users } = m;
    for (const id of [701, 702, 703, 704]) await users.upsertUser({ id, first_name: `T${id}` });
    const now = Date.now();
    await expect(tour.createTournament({ title: 'Shaxmat', gameSlug: 'shaxmat', startsAt: new Date(now), endsAt: new Date(now + 1e6), entryFeeStars: 0, prizes: [] })).rejects.toThrow(/turnir/);
    const t = await tour.createTournament({
      title: 'Bayroq kubogi', gameSlug: 'bayroq', startsAt: new Date(now - 1000), endsAt: new Date(now + 3600_000), entryFeeStars: 25,
      prizes: [{ place: 1, coins: 500, premiumDays: 7 }, { place: 2, coins: 200 }],
    });
    // pullik: bepul qo'shilib bo'lmaydi, to'lov orqali
    await expect(tour.joinFree(t.id, 701)).rejects.toThrow(/25/);
    const sku = tour.tournamentSku(t.id);
    expect(await payments.validatePreCheckout(`${sku}:701`, 20, 'XTR', 701)).toMatch(/Narx/);
    expect(await payments.validatePreCheckout(`${sku}:701`, 25, 'XTR', 701)).toBeNull();
    for (const [uid, i] of [[701, 1], [702, 2], [703, 3]] as const) {
      const r = await payments.fulfillPayment(uid, { telegram_payment_charge_id: `ch_t_${i}`, invoice_payload: `${sku}:${uid}`, total_amount: 25, currency: 'XTR' } as never);
      expect(r.duplicate).toBe(false);
    }
    expect((await payments.fulfillPayment(701, { telegram_payment_charge_id: 'ch_t_1', invoice_payload: `${sku}:701`, total_amount: 25, currency: 'XTR' } as never)).duplicate).toBe(true);
    expect(await payments.validatePreCheckout(`${sku}:701`, 25, 'XTR', 701)).toMatch(/allaqachon/);

    // bitta urinish; qo'shilmagan o'ynay olmaydi
    await tour.startAttempt(t.id, 701);
    await expect(tour.startAttempt(t.id, 701)).rejects.toThrow(/o'ynab bo'ldingiz/);
    await expect(tour.startAttempt(t.id, 704)).rejects.toThrow(/qo'shiling/);
    await tour.startAttempt(t.id, 702);
    await tour.startAttempt(t.id, 703);
    await tour.recordQuizResult(t.id, 701, 8, 9000);
    await tour.recordQuizResult(t.id, 702, 8, 7000); // teng ochko, tezroq
    await tour.recordQuizResult(t.id, 703, 5, 4000);
    expect((await tour.standings(t.id)).map((r) => r.userId)).toEqual([702, 701, 703]);

    const before = (await users.getUser(702))!.coins;
    const fin = await tour.finishTournament(t.id);
    expect(fin?.winners.map((w) => w.userId)).toEqual([702, 701, 703]);
    expect((await users.getUser(702))!.coins).toBe(before + 500);
    expect(users.hasAppPremium((await users.getUser(702))!)).toBe(true);
    expect(await tour.finishTournament(t.id)).toBeNull(); // ikkinchi marta sovrin berilmaydi
    expect((await users.getUser(702))!.coins).toBe(before + 500);
    await expect(tour.startAttempt(t.id, 703)).rejects.toThrow(/tugagan/);

    // bepul Bolta turniri: eng yaxshi natija; bekor qilish
    const b = await tour.createTournament({ title: 'Bolta haftaligi', gameSlug: 'bolta', startsAt: new Date(now - 1000), endsAt: new Date(now + 3600_000), entryFeeStars: 0, prizes: [] });
    await tour.joinFree(b.id, 704);
    await tour.recordArcadeScore('bolta', 704, 40);
    await tour.recordArcadeScore('bolta', 704, 25);
    await tour.recordArcadeScore('bolta', 703, 99); // qo'shilmagan — yozilmaydi
    expect((await tour.standings(b.id)).map((r) => [r.userId, r.score])).toEqual([[704, 40]]);
    expect((await tour.listForUser(704)).find((x) => x.id === b.id)?.me).toMatchObject({ joined: true, score: 40 });
    expect(await tour.cancelTournament(b.id)).toEqual({ refunded: 0, paid: 0 });
    await expect(tour.joinFree(b.id, 703)).rejects.toThrow(/bekor/);
  });
});

describe("admin so'zlari", () => {
  it("adds words to So'z zanjiri dictionary and So'z top pool, skipping duplicates", async () => {
    expect(await m.words.isKnownWord('bilimdonchik')).toBe(false);
    const r = await m.words.addCustomWords('zanjir', ['Bilimdonchik', 'bilimdonchik', 'olma', 'x'], 1);
    expect(r.added).toBe(1); // olma lug'atda bor, x juda qisqa, takror o'tkaziladi
    expect(await m.words.isKnownWord('BILIMDONCHIK')).toBe(true);
    await m.words.addCustomWords('soztop', ['Kosmik kema'], 1);
    expect((await m.words.soztopPool()).some((w) => w.word === 'kosmik kema')).toBe(true);
    const list = await m.words.listCustomWords('soztop');
    await m.words.deleteCustomWord(list[0]!.id);
    expect((await m.words.soztopPool()).some((w) => w.word === 'kosmik kema')).toBe(false);
  });
});

describe('shashka va billiard sessiyalari', () => {
  it('play through rooms: legal moves only, resign finishes; joining sends the bot DM hook', async () => {
    for (const id of [701, 702]) await m.users.upsertUser({ id, first_name: `P${id}` });
    const ws = { readyState: 1, send: () => {} } as never;
    const joined: number[] = [];
    m.rooms.rooms.onPlayerJoined = async (i) => { joined.push(i.userId); };
    m.rooms.rooms.onMatchStarted = async () => {};

    const sh = await m.sessions.createSession({ gameSlug: 'shashka', creatorId: 701 });
    await m.rooms.rooms.join({ ws, userId: 701, name: 'A' }, sh);
    await m.rooms.rooms.join({ ws, userId: 702, name: 'B' }, sh);
    // c3-d4: 5-qator (index 42) -> 4-qator (35)
    await expect(m.rooms.rooms.move(701, sh, { path: [42, 34] })).rejects.toThrow(/Qoidaga zid/);
    await m.rooms.rooms.move(701, sh, { path: [42, 35] });
    await expect(m.rooms.rooms.move(701, sh, { path: [44, 37] })).rejects.toThrow(/navbat/);
    await m.rooms.rooms.resign(702, sh);
    expect((await m.sessions.getSession(sh))?.winnerUserId).toBe(701);

    const bi = await m.sessions.createSession({ gameSlug: 'billiard', creatorId: 701 });
    await m.rooms.rooms.join({ ws, userId: 701, name: 'A' }, bi);
    await m.rooms.rooms.join({ ws, userId: 702, name: 'B' }, bi);
    await m.rooms.rooms.move(701, bi, { angle: 0, power: 1 });
    const s = await m.sessions.getSession(bi);
    expect((s?.state as { shots: number }).shots).toBe(1);
    expect(joined).toEqual([]); // yaratuvchi createSession'da o'tiradi; ikkinchisi qo'shilganda o'yin boshlanadi
  });
});
