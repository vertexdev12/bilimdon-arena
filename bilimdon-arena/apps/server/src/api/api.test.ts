/** HTTP API testi: admin panel, bloklash, Bolta natijasini server tomonda tekshirish (PGlite, xotirada) */
import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { boltaAdvance, boltaInit, boltaTap, type BoltaTap } from '@bilimdon/shared';

process.env.DATABASE_URL = 'pglite://memory';
process.env.BOT_TOKEN = '';
process.env.ALLOW_DEV_AUTH = 'true';
process.env.ADMIN_IDS = '900';

let app: FastifyInstance;
const as = (id: number, name = `User${id}`) => ({ authorization: `tma dev:${id}:${name}` });

beforeAll(async () => {
  const { runMigrations } = await import('../db/migrate');
  const { seedIfEmpty } = await import('../db/seed');
  const { registerRoutes } = await import('./routes');
  const Fastify = (await import('fastify')).default;
  await runMigrations();
  await seedIfEmpty();
  app = Fastify();
  const { corsOptions } = await import('./cors');
  await app.register((await import('@fastify/cors')).default, corsOptions(['https://mini.app']));
  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    reply.status(err.statusCode ?? (err.name === 'ZodError' ? 400 : 500)).send({ error: err.message });
  });
  await registerRoutes(app);
}, 30_000);

describe('API', () => {
  it('CORS lets the Mini App send PUT/PATCH/DELETE (admin panel saves)', async () => {
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const r = await app.inject({ method: 'OPTIONS', url: '/api/admin/settings/timing', headers: { origin: 'https://mini.app', 'access-control-request-method': method, 'access-control-request-headers': 'authorization,content-type' } });
      expect(r.headers['access-control-allow-methods']).toContain(method);
    }
  });

  it("o'yinlar ro'yxatida faqat ishlaydigan o'yinlar", async () => {
    const res = await app.inject({ url: '/api/games' });
    const slugs = (res.json() as { slug: string }[]).map((g) => g.slug);
    expect(slugs).toEqual(expect.arrayContaining(['quiz', 'bayroq', 'matematika', 'soz', 'emoji', 'shaxmat', 'xo', 'bolta']));
    expect(slugs).not.toContain('ludo');
  });

  it('admin panel: faqat admin; tanga, premium, narx, bloklash', async () => {
    await app.inject({ url: '/api/me', headers: as(5) });
    expect((await app.inject({ url: '/api/admin/users', headers: as(5) })).statusCode).toBe(403);
    const me = (await app.inject({ url: '/api/me', headers: as(900) })).json();
    expect(me.user.isAdmin).toBe(true);

    const list = (await app.inject({ url: '/api/admin/users?q=user5', headers: as(900) })).json();
    expect(list.users.map((u: { id: number }) => u.id)).toEqual([5]);

    const coins = await app.inject({ method: 'POST', url: '/api/admin/users/5/coins', headers: as(900), payload: { amount: 250 } });
    expect(coins.json().balance).toBe(250);
    const prem = await app.inject({ method: 'POST', url: '/api/admin/users/5/premium', headers: as(900), payload: { days: 30 } });
    expect(prem.json().user.isPremium).toBe(true);
    const revoke = await app.inject({ method: 'POST', url: '/api/admin/users/5/premium', headers: as(900), payload: { days: 0 } });
    expect(revoke.json().user.isPremium).toBe(false);

    const price = await app.inject({ method: 'PATCH', url: '/api/admin/shop/frame_gold', headers: as(900), payload: { priceCoins: 999 } });
    expect(price.json().item.priceCoins).toBe(999);
    const eco = await app.inject({ method: 'PUT', url: '/api/admin/settings/economy', headers: as(900), payload: { premiumMonthlyStars: 99 } });
    expect(eco.json().premiumMonthlyStars).toBe(99);
    expect((await app.inject({ method: 'PUT', url: '/api/admin/settings/economy', headers: as(900), payload: { premiumMonthlyStars: -5 } })).statusCode).toBe(400);

    // o'yin vaqtlari: bitta o'yinni o'zgartirish qolganlarini saqlaydi
    const tm = await app.inject({ method: 'PUT', url: '/api/admin/settings/timing', headers: as(900), payload: { answerSec: { bayroq: 7 }, voteSec: 20 } });
    expect(tm.statusCode).toBe(200);
    expect(tm.json()).toMatchObject({ answerSec: { bayroq: 7, quiz: 3, matematika: 3 }, voteSec: 20, pauseSec: 3 });
    // chegaradan tashqari qiymat rad etilmaydi — eng yaqin ruxsat etilgan qiymatga keltiriladi
    const clamped = await app.inject({ method: 'PUT', url: '/api/admin/settings/timing', headers: as(900), payload: { answerSec: { quiz: 1 }, soztopSec: 5, pauseSec: '' } });
    expect(clamped.statusCode).toBe(200);
    expect(clamped.json()).toMatchObject({ answerSec: { quiz: 2, bayroq: 7 }, soztopSec: 30, pauseSec: 1 });
    expect((await app.inject({ method: 'PUT', url: '/api/admin/settings/timing', headers: as(5), payload: { pauseSec: 5 } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/admin/settings', headers: as(900) })).json().timing.answerSec.bayroq).toBe(7);

    await app.inject({ method: 'POST', url: '/api/admin/users/5/ban', headers: as(900), payload: { banned: true } });
    expect((await app.inject({ url: '/api/me', headers: as(5) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/admin/users/900/ban', headers: as(900), payload: { banned: true } })).statusCode).toBe(400);
    await app.inject({ method: 'POST', url: '/api/admin/users/5/ban', headers: as(900), payload: { banned: false } });
    expect((await app.inject({ url: '/api/me', headers: as(5) })).statusCode).toBe(200);
  });

  it("Bolta: server natijani qayta o'ynab hisoblaydi, seed bir martalik, rekord reytingga yoziladi", async () => {
    const start = (await app.inject({ method: 'POST', url: '/api/arcade/bolta/start', headers: as(7) })).json();
    const s = boltaInit(start.seed);
    const taps: BoltaTap[] = [];
    for (let t = 0; s.alive && taps.length < 30; t += 200) {
      boltaAdvance(s, t);
      const side = s.segments[0]!.branch !== 'L' && (s.segments[0]!.hp > 1 || s.segments[1]!.branch !== 'L') ? 'L' : 'R';
      taps.push([t, side === 'L' ? 0 : 1]);
      boltaTap(s, side, t);
    }
    // vaqt hali o'tmagan bo'lsa ham (test tez ishlaydi) — 2 soniya chegarasidan oshmasin
    const short = taps.filter(([t]) => t <= 1800);
    const res = await app.inject({ method: 'POST', url: '/api/arcade/bolta/finish', headers: as(7), payload: { runId: start.runId, taps: short } });
    expect(res.statusCode).toBe(200);
    expect(res.json().score).toBeGreaterThan(0);
    expect(res.json().isRecord).toBe(true);
    const again = await app.inject({ method: 'POST', url: '/api/arcade/bolta/finish', headers: as(7), payload: { runId: start.runId, taps: short } });
    expect(again.statusCode).toBe(400);
    const top = (await app.inject({ url: '/api/arcade/bolta/top', headers: as(7) })).json();
    expect(top.rows[0]).toMatchObject({ id: 7, score: res.json().score });
    // o'ynalgan vaqtdan uzunroq natija rad etiladi
    const s2 = (await app.inject({ method: 'POST', url: '/api/arcade/bolta/start', headers: as(7) })).json();
    const fake = await app.inject({ method: 'POST', url: '/api/arcade/bolta/finish', headers: as(7), payload: { runId: s2.runId, taps: [[0, 0], [60_000, 1]] } });
    expect(fake.statusCode).toBe(400);
  });
});
