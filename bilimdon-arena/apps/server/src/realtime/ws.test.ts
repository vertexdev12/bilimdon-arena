/** WebSocket: production'dagi kabi sekin avtorizatsiyada ham ulanish bilanoq yuborilgan "join" yo'qolmasin */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import WebSocket from 'ws';

process.env.DATABASE_URL = 'pglite://memory';
process.env.BOT_TOKEN = '';
process.env.ALLOW_DEV_AUTH = 'true';

// production bazasi tarmoq orqali: avtorizatsiya (upsertUser) bir necha yuz ms oladi
vi.mock('../api/auth', async (orig) => {
  const real = await orig<typeof import('../api/auth')>();
  return { ...real, authenticate: async (raw: string) => { await new Promise((r) => setTimeout(r, 300)); return real.authenticate(raw); } };
});

let app: FastifyInstance;
let port = 0;

beforeAll(async () => {
  const { runMigrations } = await import('../db/migrate');
  const { seedIfEmpty } = await import('../db/seed');
  await runMigrations();
  await seedIfEmpty();
  const Fastify = (await import('fastify')).default;
  app = Fastify();
  await app.register((await import('@fastify/websocket')).default);
  await (await import('../api/routes')).registerRoutes(app);
  await (await import('./ws')).registerWs(app);
  await app.listen({ port: 0, host: '127.0.0.1' });
  port = (app.server.address() as { port: number }).port;
}, 30_000);
afterAll(() => app?.close());

/** Brauzerdagidek: ochilishi bilan darhol join yuboradi, birinchi snapshot'ni kutadi */
function joinNow(userId: number, sessionId: string) {
  return new Promise<{ status: string; players: number }>((resolve, reject) => {
    const w = new WebSocket(`ws://127.0.0.1:${port}/ws?initData=${encodeURIComponent(`dev:${userId}:U${userId}`)}`);
    const t = setTimeout(() => { w.close(); reject(new Error('snapshot kelmadi (Ulanmoqda… da qotdi)')); }, 3000);
    w.on('open', () => w.send(JSON.stringify({ t: 'join', sessionId })));
    w.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.t === 'snapshot') { clearTimeout(t); resolve({ status: m.session.status, players: m.session.players.length }); w.close(); }
    });
    w.on('error', reject);
  });
}

describe('realtime ws', () => {
  it.each(['xo', 'shaxmat', 'shashka', 'billiard'])('%s: join sent right after open is not lost while auth is slow', async (gameSlug) => {
    const r = await app.inject({ method: 'POST', url: '/api/sessions', headers: { authorization: 'tma dev:950:Host' }, payload: { gameSlug } });
    const { id } = r.json() as { id: string };
    expect(await joinNow(950, id)).toMatchObject({ status: 'waiting', players: 1 });
    expect(await joinNow(951, id)).toMatchObject({ status: 'active', players: 2 });
  });

  it('kod bilan qo\'shilish: kod → sessiya → o\'yin boshlanadi; boshlangach kod ishlamaydi', async () => {
    const h = (id: number) => ({ authorization: `tma dev:${id}:U${id}` });
    const r = await app.inject({ method: 'POST', url: '/api/sessions', headers: h(960), payload: { gameSlug: 'shashka' } });
    const { id, joinCode } = r.json() as { id: string; joinCode: string };
    expect(joinCode).toMatch(/^\d{6}$/);
    expect(await joinNow(960, id)).toMatchObject({ status: 'waiting', players: 1 });

    // bo'sh joy bilan yozilgan kod ham qabul qilinadi
    const j = await app.inject({ method: 'POST', url: '/api/sessions/join-code', headers: h(961), payload: { code: `${joinCode.slice(0, 3)} ${joinCode.slice(3)}` } });
    expect(j.json()).toEqual({ id, gameSlug: 'shashka' });
    expect(await joinNow(961, j.json().id)).toMatchObject({ status: 'active', players: 2 });

    // o'yin boshlangach kod endi ishlamaydi
    const again = await app.inject({ method: 'POST', url: '/api/sessions/join-code', headers: h(962), payload: { code: joinCode } });
    expect(again.statusCode).toBe(404);
  });

  it('kodni taxmin qilib topishga qarshi: 10 ta noto\'g\'ri urinishdan keyin bloklanadi', async () => {
    const h = { authorization: 'tma dev:970:Taxminchi' };
    for (let i = 0; i < 10; i++) {
      const r = await app.inject({ method: 'POST', url: '/api/sessions/join-code', headers: h, payload: { code: '000000' } });
      expect(r.statusCode).toBe(404);
    }
    const r = await app.inject({ method: 'POST', url: '/api/sessions/join-code', headers: h, payload: { code: '000000' } });
    expect(r.statusCode).toBe(429);
  });

  it('tasodifiy raqib: ikki kishi qidiradi → bitta duel, ikkalasi kirib o\'ynaydi', async () => {
    const mm = (id: number, gameSlug = 'xo') => app.inject({ method: 'POST', url: '/api/matchmaking', headers: { authorization: `tma dev:${id}:M${id}` }, payload: { gameSlug } }).then((r) => r.json());
    expect(await mm(980)).toMatchObject({ status: 'waiting', searching: 1 });
    expect(await mm(980)).toMatchObject({ status: 'waiting', searching: 1 }); // qayta so'rov — navbatda bitta
    const b = await mm(981);
    expect(b).toMatchObject({ status: 'matched', gameSlug: 'xo', opponent: 'M980' });
    const a = await mm(980);
    expect(a).toMatchObject({ status: 'matched', sessionId: b.sessionId, opponent: 'M981' });
    expect(await joinNow(981, b.sessionId)).toMatchObject({ status: 'active', players: 2 });
    expect(await joinNow(980, a.sessionId)).toMatchObject({ status: 'active', players: 2 });
  });

  it('tasodifiy raqib: bekor qilish va yopilgan ilova navbatdan chiqadi; boshqa o\'yin navbati aralashmaydi', async () => {
    const { findMatch, cancelMatch } = await import('../modules/matchmaking');
    const { upsertUser } = await import('../modules/users');
    for (const id of [990, 991, 992, 993, 994]) await upsertUser({ id, first_name: `U${id}` });
    const t0 = 1_000_000;
    expect(await findMatch({ id: 990, name: 'A' }, 'shashka', t0)).toMatchObject({ status: 'waiting' });
    cancelMatch(990);
    expect(await findMatch({ id: 991, name: 'B' }, 'shashka', t0 + 1000)).toMatchObject({ status: 'waiting', searching: 1 });
    // B ilovani yopdi (so'rov kelmayapti) — 8 soniyadan keyin C uni olmaydi
    expect(await findMatch({ id: 992, name: 'C' }, 'shashka', t0 + 10_000)).toMatchObject({ status: 'waiting', searching: 1 });
    // boshqa o'yinni qidirayotgan bilan juftlanmaydi
    expect(await findMatch({ id: 993, name: 'D' }, 'billiard', t0 + 11_000)).toMatchObject({ status: 'waiting', searching: 1 });
    expect(await findMatch({ id: 994, name: 'E' }, 'shashka', t0 + 12_000)).toMatchObject({ status: 'matched', opponent: 'C' });
  });
});
