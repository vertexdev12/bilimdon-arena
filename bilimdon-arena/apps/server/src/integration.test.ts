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
});
