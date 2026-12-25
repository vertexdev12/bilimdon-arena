/**
 * Integratsion test: haqiqiy Postgres (PGlite, xotirada) + migratsiyalar + seed.
 * Tekshiriladi: referal anti-cheat, Stars to'lovining idempotentligi, balans, real-time X-O sessiyasi.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';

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
    await m.users.upsertUser({ id: 2, first_name: 'Dost' });
    expect((await m.referral.registerReferral(1, 2)).ok).toBe(true);
    expect((await m.referral.registerReferral(2, 2)).ok).toBe(false); // o'zini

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

  it('referal: guruhda yozgan (lekin o\'ynamagan) do\'st ham hisoblanadi; o\'ynagan eski akkaunt — yo\'q; xabarlar boradi; milestone o\'tkazib yuborilmaydi', async () => {
    const sent: [number, string][] = [];
    m.referral.referralNotify.send = async (chatId: number, text: string) => { sent.push([chatId, text]); };
    await m.users.upsertUser({ id: 30, first_name: 'Taklifchi' });
    // do'st botni avval guruhda ko'rgan: bazada bor, lekin hali o'ynamagan
    await m.users.upsertUser({ id: 31, first_name: 'Guruhdan' });
    expect((await m.referral.registerReferral(30, 31)).ok).toBe(true);
    expect(sent.some(([c, t]) => c === 30 && /Guruhdan/.test(t))).toBe(true);
    // ikkinchi marta (boshqa odam havolasi) — o'zgarmaydi
    await m.users.upsertUser({ id: 39, first_name: 'Boshqa' });
    expect((await m.referral.registerReferral(39, 31)).ok).toBe(false);
    // allaqachon o'ynagan eski foydalanuvchi — referal bo'lmaydi
    await m.users.upsertUser({ id: 32, first_name: 'Eski' });
    await m.db.db.update(m.db.schema.users).set({ xp: 50 }).where(eq(m.db.schema.users.id, 32));
    expect((await m.referral.registerReferral(30, 32)).ok).toBe(false);

    // 31 + yana 3 do'st; 2 tasi bir vaqtda faollashsa ham 3-do'st bonusi beriladi
    for (const id of [33, 34, 35]) { await m.users.upsertUser({ id, first_name: `D${id}` }); await m.referral.registerReferral(30, id); }
    const play = async (id: number) => { for (let i = 0; i < 3; i++) await m.referral.onGameFinishedForReferral(id, 'normal', 70); };
    await play(31);
    await Promise.all([play(33), play(34)]);
    const u = (await m.users.getUser(30))!;
    expect(u.coins).toBe(3 * 100 + 300);
    expect(u.premiumUntil).toBeTruthy();
    expect(sent.some(([c, t]) => c === 30 && /\+100/.test(t))).toBe(true);
    await play(35);
    expect((await m.users.getUser(30))!.coins).toBe(4 * 100 + 300);
  });

  it('tanga: bir xil kalit bilan parallel 5 so\'rov — faqat bittasi yoziladi, qolganlari xatosiz "allaqachon"', async () => {
    await m.users.upsertUser({ id: 40, first_name: 'Parallel' });
    const res = await Promise.all(Array.from({ length: 5 }, () => m.coins.changeCoins({ userId: 40, amount: 70, reason: 'test', idempotencyKey: 'par:1' })));
    expect(res.filter((r) => r.applied)).toHaveLength(1);
    expect((await m.users.getUser(40))!.coins).toBe(70);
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

  it('turnir: Stars bilan kirish, qayta urinish sotib olish (eng yaxshi natija), Stars sovrini; bekor qilish', async () => {
    const { tour, payments, users } = m;
    for (const id of [701, 702, 703, 704]) await users.upsertUser({ id, first_name: `T${id}` });
    const now = Date.now();
    await expect(tour.createTournament({ title: 'Shaxmat', gameSlug: 'shaxmat', startsAt: new Date(now), endsAt: new Date(now + 1e6), entryFeeStars: 0, prizes: [] })).rejects.toThrow(/turnir/);
    const t = await tour.createTournament({
      title: 'Bayroq kubogi', gameSlug: 'bayroq', startsAt: new Date(now - 1000), endsAt: new Date(now + 3600_000), entryFeeStars: 25,
      prizes: [{ place: 1, coins: 500, premiumDays: 7, stars: 100 }, { place: 2, coins: 200 }], maxAttempts: 2,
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
    // ishlatilmagan urinish bor — yana sotib olib bo'lmaydi
    expect(await payments.validatePreCheckout(`${sku}:701`, 25, 'XTR', 701)).toMatch(/ishlatilmagan/);

    // urinish tugagach — yana bitta sotib olinadi (maksimal 2 ta); eng yaxshi natija qoladi
    await tour.startAttempt(t.id, 701);
    await expect(tour.startAttempt(t.id, 701)).rejects.toThrow(/Yana bitta urinish — 25/);
    await tour.recordQuizResult(t.id, 701, 8, 9000);
    expect(await payments.validatePreCheckout(`${sku}:701`, 25, 'XTR', 701)).toBeNull();
    await payments.fulfillPayment(701, { telegram_payment_charge_id: 'ch_t_1b', invoice_payload: `${sku}:701`, total_amount: 25, currency: 'XTR' } as never);
    const second = await tour.startAttempt(t.id, 701);
    expect([second.attempt, second.allowed]).toEqual([2, 2]);
    await tour.recordQuizResult(t.id, 701, 3, 2000); // yomonroq — eski natija qoladi
    await expect(tour.startAttempt(t.id, 701)).rejects.toThrow(/hammasidan/);
    expect(await payments.validatePreCheckout(`${sku}:701`, 25, 'XTR', 701)).toMatch(/hammasini/);
    await expect(tour.startAttempt(t.id, 704)).rejects.toThrow(/qo'shiling/);
    await tour.startAttempt(t.id, 702);
    await tour.startAttempt(t.id, 703);
    await tour.recordQuizResult(t.id, 702, 8, 7000); // teng ochko, tezroq
    await tour.recordQuizResult(t.id, 703, 5, 4000);
    expect((await tour.standings(t.id)).map((r) => r.userId)).toEqual([702, 701, 703]);

    const before = (await users.getUser(702))!.coins;
    const fin = await tour.finishTournament(t.id);
    expect(fin?.winners.map((w) => w.userId)).toEqual([702, 701, 703]);
    expect((await users.getUser(702))!.coins).toBe(before + 500);
    expect(users.hasAppPremium((await users.getUser(702))!)).toBe(true);
    const sp = await m.db.db.select().from(m.db.schema.starPrizes);
    expect(sp.map((r) => [r.userId, r.place, r.stars, r.status])).toEqual([[702, 1, 100, 'pending']]);
    expect((await tour.listForAdmin()).find((x) => x.id === t.id)?.starsCollected).toBe(4 * 25);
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
  it("lug'atda topilmagan so'zlar yig'iladi, admin tasdiqlasa qabul qilinadi", async () => {
    await m.words.recordMiss('Qizilqumchik', -100);
    await m.words.recordMiss('qizilqumchik', -101);
    await m.words.recordMiss('xatoo-so-z', -100); // noto'g'ri shakl — yozilmaydi
    await m.words.recordMiss('yolg‘onchikboy', -100);
    // parallel yozuvlar ham bitta qatorga tushadi
    await Promise.all(Array.from({ length: 5 }, () => m.words.recordMiss("yolg'onchikboy", -100)));
    const list = await m.words.listMisses();
    expect(list.map((x) => [x.word, x.count])).toEqual([["yolg'onchikboy", 6], ['qizilqumchik', 2]]);
    const r = await m.words.resolveMisses(['qizilqumchik'], true, 1);
    expect(r.added).toBe(1);
    expect(await m.words.isKnownWord('Qizilqumchik')).toBe(true);
    await m.words.resolveMisses(["yolg'onchikboy"], false, 1);
    expect(await m.words.isKnownWord("yolg'onchikboy")).toBe(false);
    expect(await m.words.listMisses()).toEqual([]);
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

describe("do'kon, guruh obunasi va anti-cheat", () => {
  it("buy is atomic (no double charge), equip/unequip, consumables and the daily hint", async () => {
    const shop = await import('./modules/shop');
    const daily = await import('./modules/daily');
    await m.users.upsertUser({ id: 801, first_name: 'Xaridor' });
    await m.coins.changeCoins({ userId: 801, amount: 1000, reason: 'test' });
    // bir vaqtda ikki xarid — faqat bittasi o'tadi
    const res = await Promise.allSettled([shop.buyItem(801, 'frame_gold'), shop.buyItem(801, 'frame_gold')]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await m.users.getUser(801))!.coins).toBe(200);
    await expect(shop.buyItem(801, 'frame_fire')).rejects.toThrow(/yetarli/);
    await expect(shop.equipItem(801, 'frame_fire', true)).rejects.toThrow(/yo'q/);
    expect((await shop.equipItem(801, 'frame_gold', true)).frame).toBe('frame_gold');
    expect((await shop.equipItem(801, 'frame_gold', false)).frame).toBeNull();
    // eski boostlar sotilmaydi
    await expect(shop.buyItem(801, 'boost_5050')).rejects.toThrow(/sotilmaydi/);
    // harf ochish: sarflanadi, kuniga 2 ta
    await expect(daily.useDailyHint(801)).rejects.toThrow(/qolmagan/);
    for (let i = 0; i < 3; i++) await shop.buyItem(801, 'hint_daily');
    const d1 = await daily.useDailyHint(801);
    expect(d1.hints).toHaveLength(1);
    expect(d1.hintItems).toBe(2);
    await daily.useDailyHint(801);
    await expect(daily.useDailyHint(801)).rejects.toThrow(/2 ta/);
  });

  it('streak shield keeps the streak after one missed day', async () => {
    const shop = await import('./modules/shop');
    const { dailyKey } = await import('@bilimdon/shared');
    await m.users.upsertUser({ id: 802, first_name: 'Seriya' });
    await m.coins.changeCoins({ userId: 802, amount: 150, reason: 'test' });
    await shop.buyItem(802, 'boost_streak');
    const { eq } = await import('drizzle-orm');
    await m.db.db.update(m.db.schema.users).set({ streakDays: 9, lastActiveDay: dailyKey(new Date(Date.now() - 2 * 86400_000)) }).where(eq(m.db.schema.users.id, 802));
    await m.users.touchDailyStreak(802);
    expect((await m.users.getUser(802))!.streakDays).toBe(10);
    expect(await shop.itemCount(802, 'boost_streak')).toBe(0);
  });

  it('group access: trial → expired → paid via Stars (idempotent), free groups', async () => {
    const ga = await import('./modules/groupAccess');
    const settings = await import('./modules/settings');
    const { eq } = await import('drizzle-orm');
    const { db, schema } = m.db;
    await m.users.upsertUser({ id: 803, first_name: 'Tolovchi' });
    await db.insert(schema.groups).values({ id: -100777, title: 'Pullik guruh' });
    expect((await ga.groupAccess(-100777)).kind).toBe('off'); // standart: o'chiq
    await settings.setSetting('groupAccess', { enabled: true, monthlyStars: 100, trialDays: 3 });
    ga.invalidateGroupAccess(-100777);
    expect((await ga.groupAccess(-100777)).kind).toBe('trial');
    await db.update(schema.groups).set({ createdAt: new Date(Date.now() - 10 * 86400_000) }).where(eq(schema.groups.id, -100777));
    await settings.setSetting('groupAccess', { enabledAt: new Date(Date.now() - 10 * 86400_000).toISOString() });
    ga.invalidateGroupAccess(-100777);
    expect((await ga.groupAccess(-100777)).ok).toBe(false);

    const payload = 'group_month:803:-100777';
    expect(await m.payments.validatePreCheckout(payload, 100, 'XTR', 803)).toBeNull();
    expect(await m.payments.validatePreCheckout(payload, 50, 'XTR', 803)).toMatch(/Narx/);
    expect(await m.payments.validatePreCheckout('group_month:803:-1', 100, 'XTR', 803)).toMatch(/Guruh/);
    const sp = { currency: 'XTR', total_amount: 100, invoice_payload: payload, telegram_payment_charge_id: 'grp_1', provider_payment_charge_id: '' };
    const r = await m.payments.fulfillPayment(803, sp as never);
    expect('groupId' in r && r.groupId).toBe(-100777);
    expect((await m.payments.fulfillPayment(803, sp as never)).duplicate).toBe(true);
    const a = await ga.groupAccess(-100777);
    expect(a.kind).toBe('paid');
    expect(a.until!.getTime()).toBeGreaterThan(Date.now() + 29 * 86400_000);

    await db.insert(schema.groups).values({ id: -100778, title: 'Hamkor', createdAt: new Date(Date.now() - 30 * 86400_000) });
    expect((await ga.groupAccess(-100778)).ok).toBe(false);
    await ga.setGroupFree(-100778, true);
    expect((await ga.groupAccess(-100778)).kind).toBe('free');
    await settings.setSetting('groupAccess', { enabled: false });
  });

  it('farmed duels (instant resign, same pair over and over) give no points', async () => {
    for (const id of [811, 812]) await m.users.upsertUser({ id, first_name: `F${id}` });
    const ws = { readyState: 1, send: () => {} } as never;
    m.rooms.rooms.onMatchStarted = async () => {};
    const id = await m.sessions.createSession({ gameSlug: 'xo', creatorId: 811 });
    await m.rooms.rooms.join({ ws, userId: 812, name: 'B' }, id);
    await m.rooms.rooms.resign(812, id);
    expect((await m.users.getUser(811))!.xp).toBe(0);
    const g = await m.lb.globalRank(811);
    expect(g).toBeNull();
  });
});

describe('guruh litsenziyasi, vazifalar', () => {
  it('enabling paid mode gives existing old groups a fresh trial instead of blocking them', async () => {
    const ga = await import('./modules/groupAccess');
    const settings = await import('./modules/settings');
    const { db, schema } = m.db;
    await settings.setSetting('groupAccess', { enabled: false });
    await db.insert(schema.groups).values({ id: -100800, title: 'Eski guruh', createdAt: new Date(Date.now() - 60 * 86400_000) });
    const cfg = await settings.setSetting('groupAccess', { enabled: true, trialDays: 3 });
    expect(cfg.enabledAt).toBeTruthy();
    const a = await ga.groupAccess(-100800);
    expect(a).toMatchObject({ ok: true, kind: 'trial' });
    expect(a.until!.getTime() - Date.parse(cfg.enabledAt!)).toBe(3 * 86400_000);
    // qayta saqlash (allaqachon yoqilgan) sinovni yangilamaydi
    expect((await settings.setSetting('groupAccess', { dailyCoins: 90 })).enabledAt).toBe(cfg.enabledAt);
    ga.invalidateGroupAccess(-100800);
    await settings.setSetting('groupAccess', { enabled: true, trialDays: 0 });
    ga.invalidateGroupAccess(-100800);
    expect((await ga.groupAccess(-100800)).ok).toBe(false);
  });
  it('coins plan: charged now and every midnight, stops when coins run out; binds to the group the owner adds the bot to', async () => {
    const ga = await import('./modules/groupAccess');
    const settings = await import('./modules/settings');
    const { dailyKey } = await import('@bilimdon/shared');
    const { eq } = await import('drizzle-orm');
    const { db, schema } = m.db;
    await settings.setSetting('groupAccess', { enabled: true, monthlyStars: 100, dailyCoins: 100, trialDays: 0 });
    await m.users.upsertUser({ id: 901, first_name: 'Egasi' });
    await m.coins.changeCoins({ userId: 901, amount: 250, reason: 'test' });
    await db.insert(schema.groups).values({ id: -100901, title: 'Mening guruhim' });
    expect((await ga.groupAccess(-100901)).ok).toBe(false);

    const l = await ga.activateCoinsPlan(901, {});
    expect((await m.users.getUser(901))!.coins).toBe(150);
    expect((await ga.myLicenses(901))[0]).toMatchObject({ plan: 'coins', active: true, group: null, autoRenew: true });
    // ikkinchi marta bosish bugun qayta yechmaydi
    await ga.activateCoinsPlan(901, { licenseId: l.id });
    expect((await m.users.getUser(901))!.coins).toBe(150);

    // bot guruhga qo'shildi → litsenziya ulandi
    expect((await ga.bindLicense(901, -100901))?.id).toBe(l.id);
    expect(await ga.groupAccess(-100901)).toMatchObject({ ok: true, kind: 'paid', plan: 'coins', ownerId: 901 });
    expect((await ga.myLicenses(901))[0]!.nextPayment!.getTime()).toBe(ga.nextMidnight().getTime());
    // boshqa odam band guruhni egallay olmaydi
    await m.users.upsertUser({ id: 902, first_name: 'Begona' });
    await expect(ga.activateCoinsPlan(902, { groupId: -100901 })).rejects.toThrow(/allaqachon/);

    // yarim tun: kecha to'langan → bugun yechiladi
    const yesterday = dailyKey(new Date(Date.now() - 86400_000));
    const { sql } = await import('drizzle-orm');
    // kun almashishini simulyatsiya: bugungi yechim "kechagi" bo'ladi
    const toYesterday = async () => {
      await db.update(schema.groupLicenses).set({ paidDay: yesterday }).where(eq(schema.groupLicenses.id, l.id));
      await db.update(schema.coinTransactions).set({ idempotencyKey: sql`${schema.coinTransactions.idempotencyKey} || ':old' || ${schema.coinTransactions.id}` })
        .where(sql`${schema.coinTransactions.idempotencyKey} like 'glic:%' and ${schema.coinTransactions.idempotencyKey} not like '%:old%'`);
    };
    await toYesterday();
    expect(await ga.chargeDailyLicenses()).toEqual({ charged: 1, stopped: 0, errors: 0 });
    expect((await m.users.getUser(901))!.coins).toBe(50);
    expect(await ga.chargeDailyLicenses()).toEqual({ charged: 0, stopped: 0, errors: 0 }); // idempotent
    // keyingi kun: tanga yetmaydi → to'xtaydi va avtomatik yechish o'chadi
    await toYesterday();
    expect(await ga.chargeDailyLicenses()).toEqual({ charged: 0, stopped: 1, errors: 0 });
    expect((await m.users.getUser(901))!.coins).toBe(50);
    expect((await ga.groupAccess(-100901)).ok).toBe(false);
    expect((await ga.getLicense(l.id))!.autoRenew).toBe(false);
    // qayta urinishda yana yechilmaydi (tanga qo'shilsa ham — egasi o'zi qayta yoqadi)
    await m.coins.changeCoins({ userId: 901, amount: 500, reason: 'test' });
    expect((await ga.chargeDailyLicenses()).charged).toBe(0);
    expect((await m.users.getUser(901))!.coins).toBe(550);
    await m.coins.changeCoins({ userId: 901, amount: -500, reason: 'test' });
    await expect(ga.activateCoinsPlan(901, { licenseId: l.id })).rejects.toThrow(/yetarli/);
    await settings.setSetting('groupAccess', { enabled: false });
  });

  it('stars plan: invoice → payment (+30 days, monthly renewals extend), then bound via startgroup', async () => {
    const ga = await import('./modules/groupAccess');
    const settings = await import('./modules/settings');
    await settings.setSetting('groupAccess', { enabled: true, monthlyStars: 100, dailyCoins: 100, trialDays: 0 });
    await m.users.upsertUser({ id: 903, first_name: 'Stars' });
    const fakeApi = { createInvoiceLink: async (...a: unknown[]) => `https://t.me/$inv?p=${a[2]}` } as never;
    const link = await ga.createLicenseInvoiceLink(fakeApi, 903, {});
    const payload = decodeURIComponent(link.split('p=')[1]!);
    expect(payload).toMatch(/^glic:903:\d+$/);
    // qayta bosish yangi qator yaratmaydi
    expect(await ga.createLicenseInvoiceLink(fakeApi, 903, {})).toBe(link);
    expect(await m.payments.validatePreCheckout(payload, 100, 'XTR', 903)).toBeNull();
    expect(await m.payments.validatePreCheckout(payload, 100, 'XTR', 1)).toMatch(/mos emas/);
    expect(await m.payments.validatePreCheckout(payload, 90, 'XTR', 903)).toMatch(/Narx/);
    const pay = (id: string) => m.payments.fulfillPayment(903, { currency: 'XTR', total_amount: 100, invoice_payload: payload, telegram_payment_charge_id: id } as never);
    const r = await pay('lic_1');
    expect('license' in r && r.license?.paidUntil).toBeTruthy();
    await pay('lic_2'); // oylik yangilanish
    const [v] = await ga.myLicenses(903);
    expect(v!.until!.getTime()).toBeGreaterThan(Date.now() + 59 * 86400_000);
    await m.db.db.insert(m.db.schema.groups).values({ id: -100903, title: 'Stars guruh' });
    expect((await ga.bindLicense(903, -100903, v!.id))?.groupId).toBe(-100903);
    expect(await ga.groupAccess(-100903)).toMatchObject({ ok: true, plan: 'stars' });
    await settings.setSetting('groupAccess', { enabled: false });
  });

  it('review fixes: no double billing, missed-day charge, supergroup migration, per-attempt questions, refund on closed tournament', async () => {
    const ga = await import('./modules/groupAccess');
    const settings = await import('./modules/settings');
    const t = await import('./modules/tournaments');
    const { dailyKey } = await import('@bilimdon/shared');
    const { eq } = await import('drizzle-orm');
    const { db, schema } = m.db;
    await settings.setSetting('groupAccess', { enabled: true, monthlyStars: 100, dailyCoins: 100, trialDays: 0 });
    await m.users.upsertUser({ id: 910, first_name: 'Ikki' });
    await m.coins.changeCoins({ userId: 910, amount: 1000, reason: 'test' });

    // tanga rejasi: qayta bosish ikkinchi litsenziya ochmaydi va qayta yechmaydi
    const a = await ga.activateCoinsPlan(910, {});
    const b = await ga.activateCoinsPlan(910, {});
    expect(b.id).toBe(a.id);
    expect((await m.users.getUser(910))!.coins).toBe(900);

    // faol Stars obunasiga ikkinchi obuna ochilmaydi
    await m.users.upsertUser({ id: 911, first_name: 'Stars2' });
    const fakeApi = { createInvoiceLink: async () => 'https://t.me/$inv' } as never;
    await ga.createLicenseInvoiceLink(fakeApi, 911, {});
    const [draft] = await db.select().from(schema.groupLicenses).where(eq(schema.groupLicenses.ownerId, 911));
    await ga.fulfillLicensePurchase(draft!.id);
    await expect(ga.createLicenseInvoiceLink(fakeApi, 911, {})).rejects.toThrow(/allaqachon faol/);
    await expect(ga.createLicenseInvoiceLink(fakeApi, 911, { licenseId: draft!.id })).rejects.toThrow(/allaqachon faol/);

    // server bir kun o'chiq bo'lgan: 2 kun oldin to'langan litsenziya ham bugun yechiladi
    const twoDaysAgo = dailyKey(new Date(Date.now() - 2 * 86400_000));
    await db.update(schema.groupLicenses).set({ paidDay: twoDaysAgo }).where(eq(schema.groupLicenses.id, a.id));
    const r = await ga.chargeDailyLicenses();
    expect(r.charged).toBeGreaterThanOrEqual(1);
    expect((await ga.getLicense(a.id))!.paidDay).toBe(dailyKey());

    // supergroup'ga o'tish: litsenziya va bepul belgisi yangi ID'ga ko'chadi
    await db.insert(schema.groups).values([{ id: -910, title: 'Oddiy guruh', isFree: true }, { id: -100910, title: 'Yangi' }]);
    expect((await ga.bindLicense(910, -910))?.id).toBe(a.id);
    await ga.migrateGroup(-910, -100910, 'Super guruh');
    await ga.migrateGroup(-910, -100910); // takror — xavfsiz
    expect((await ga.getLicense(a.id))!.groupId).toBe(-100910);
    expect(await ga.groupAccess(-100910)).toMatchObject({ ok: true, kind: 'free' });
    expect((await db.query.groups.findFirst({ where: eq(schema.groups.id, -100910) }))!.title).toBe('Super guruh');
    await settings.setSetting('groupAccess', { enabled: false });

    // har urinish — boshqa savollar, lekin N-urinish hamma uchun bir xil
    expect(t.attemptSeed(12345, 1)).toBe(12345);
    expect(t.attemptSeed(12345, 2)).not.toBe(12345);
    expect(t.attemptSeed(12345, 2)).toBe(t.attemptSeed(12345, 2));
    expect(new Set([1, 2, 3, 4, 5].map((n) => t.attemptSeed(777, n))).size).toBe(5);

    // bekor qilingan turnirga kechikkan to'lov: qatnashchi yozilmaydi, to'lov qaytarilishi kerak
    const tour = await t.createTournament({ title: 'Bekor', gameSlug: 'quiz', entryFeeStars: 10, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3600_000), prizes: [] });
    await t.cancelTournament(tour.id);
    await expect(m.payments.fulfillPayment(910, { currency: 'XTR', total_amount: 10, invoice_payload: `tour_${tour.id}:910`, telegram_payment_charge_id: 'late_1' } as never))
      .rejects.toBeInstanceOf(m.payments.RefundNeededError);
    expect(await db.query.tournamentEntries.findFirst({ where: (e, { and, eq: q }) => and(q(e.tournamentId, tour.id), q(e.userId, 910)) })).toBeFalsy();
    const refunded: string[] = [];
    await m.payments.refundFailedPayment({ refundStarPayment: async (_u: number, ch: string) => { refunded.push(ch); } } as never, 910,
      { currency: 'XTR', total_amount: 10, invoice_payload: `tour_${tour.id}:910`, telegram_payment_charge_id: 'late_1' } as never);
    expect(refunded).toEqual(['late_1']);
    expect((await db.query.payments.findFirst({ where: eq(schema.payments.telegramChargeId, 'late_1') }))!.status).toBe('refunded');
  });

  it('daily quests are claimed once after completion; channel tasks check membership', async () => {
    const q = await import('./modules/quests');
    const { dailyKey } = await import('@bilimdon/shared');
    await m.users.upsertUser({ id: 904, first_name: 'Vazifa' });
    const api = (status: string) => ({ getChatMember: async () => ({ status }) }) as never;
    await expect(q.claimQuest(api('member'), 904, 'play3')).rejects.toThrow(/bajarilmagan/);
    await m.db.db.insert(m.db.schema.dailyProgress).values({ userId: 904, day: dailyKey(), gamesPlayed: 3 });
    const res = await Promise.allSettled([q.claimQuest(api('member'), 904, 'play3'), q.claimQuest(api('member'), 904, 'play3')]);
    expect(res.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await m.users.getUser(904))!.coins).toBe(30);
    expect((await q.listQuests(904)).find((x) => x.id === 'play3')).toMatchObject({ claimed: true, progress: 3 });

    const t = await q.addChannelTask({ chatId: -100555, title: "Kanalga obuna bo'ling", url: 'https://t.me/kanal', rewardCoins: 70 });
    await expect(q.claimQuest(api('left'), 904, `ch_${t.id}`)).rejects.toThrow(/obuna bo'ling/);
    await q.claimQuest(api('member'), 904, `ch_${t.id}`);
    await expect(q.claimQuest(api('member'), 904, `ch_${t.id}`)).rejects.toThrow(/allaqachon/);
    expect((await m.users.getUser(904))!.coins).toBe(100);
    expect((await q.listQuests(904)).find((x) => x.id === `ch_${t.id}`)).toMatchObject({ kind: 'channel', claimed: true, url: 'https://t.me/kanal' });
  });
});
