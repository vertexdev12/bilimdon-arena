/** Admin guruhni bloklaganda bot u yerda umuman ishlamasligi (PGlite + soxta Telegram API) */
import { beforeAll, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Bot } from 'grammy';
import type { FastifyInstance } from 'fastify';

process.env.DATABASE_URL = 'pglite://memory';
process.env.BOT_TOKEN = '1:test';
process.env.ALLOW_DEV_AUTH = 'true';
process.env.ADMIN_IDS = '900';

const G = -100555;
let bot: Bot, app: FastifyInstance;
let calls: { method: string; payload: Record<string, unknown> }[] = [];
let n = 0;
const admin = { authorization: 'tma dev:900:Admin' };
const from = { id: 71, is_bot: false, first_name: 'Ali' };
const chat = (id = G) => ({ id, type: 'supergroup' as const, title: 'Shubhali guruh' });
const base = (id?: number) => ({ message_id: ++n, date: 1, chat: chat(id), from });
const command = (text: string, id?: number) => bot.handleUpdate({
  update_id: ++n, message: { ...base(id), text, entities: [{ type: 'bot_command', offset: 0, length: text.length }] },
} as never);
const member = (from_: string, to: string) => bot.handleUpdate({
  update_id: ++n, my_chat_member: { chat: chat(), from, date: 1, old_chat_member: { status: from_, user: { id: 1 } }, new_chat_member: { status: to, user: { id: 1 } } },
} as never);
const block = (isBlocked: boolean, id = G) => app.inject({ method: 'POST', url: `/api/admin/groups/${id}`, headers: admin, payload: { isBlocked } });
const list = async (qs: string) => (await app.inject({ url: `/api/admin/groups?${qs}`, headers: admin })).json().groups as { id: number; isBlocked: boolean; access: string; addedBy: { id: number } | null }[];

beforeAll(async () => {
  await (await import('../db/migrate')).runMigrations();
  await (await import('../db/seed')).seedIfEmpty();
  app = (await import('fastify')).default();
  await (await import('../api/routes')).registerRoutes(app);
  bot = (await import('./bot')).createBot();
  bot.botInfo = { id: 1, is_bot: true, first_name: 'B', username: 'testbot' } as never;
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as never });
    return { ok: true, result: { message_id: ++n, date: 1, chat: chat() } } as never;
  });
}, 30_000);

it('bloklangan guruhda bot jim, qayta qo\'shilsa ham; ligada ko\'rinmaydi; blokdan chiqarilsa ishlaydi', async () => {
  const { db, schema } = await import('../db/client');
  const lb = await import('../modules/leaderboard');
  await member('left', 'member');
  await command('/zanjir');
  expect(calls.length).toBeGreaterThan(0);
  await lb.addPoints({ userId: 71, points: 5, gameSlug: 'quiz', groupId: G });
  expect((await lb.top({ scope: 'group_league' })).map((r) => r.id)).toContain(G);
  expect(await list('q=555')).toEqual([]);
  expect(await list(`q=${G}`)).toMatchObject([{ id: G, isBlocked: false, addedBy: { id: 71 } }]);

  expect((await app.inject({ method: 'POST', url: `/api/admin/groups/${G}`, headers: { authorization: 'tma dev:71:Ali' }, payload: { isBlocked: true } })).statusCode).toBe(403);
  expect((await block(true, -999)).statusCode).toBe(404);
  expect((await block(true)).json().access.kind).toBe('blocked');

  calls = [];
  for (const c of ['/quiz math', '/zanjir', '/shaxmat', '/start', '/help', '/reyting']) await command(c);
  await member('member', 'kicked');
  expect(await list('filter=all')).toEqual([]);
  expect(await list('filter=blocked')).toMatchObject([{ id: G, access: 'blocked' }]);
  await member('kicked', 'member');
  await command('/help');
  expect(calls).toEqual([]);
  await bot.handleUpdate({ update_id: ++n, callback_query: { id: 'x', from, chat_instance: '1', data: 'zj:join', message: base() } } as never);
  expect(calls.map((c) => c.method)).toEqual(['answerCallbackQuery']);
  expect((await lb.top({ scope: 'group_league' })).map((r) => r.id)).not.toContain(G);

  await block(false);
  calls = [];
  await command('/zanjir'); // bloklanganda eski o'yin to'xtagan — yangisi boshlanadi
  expect(calls.length).toBeGreaterThan(0);
  expect(JSON.stringify(calls)).not.toContain("o'yin ketmoqda");
  expect(JSON.stringify(calls)).not.toContain('Tugashini kuting');

  // supergroup'ga aylansa blok yangi ID'ga ko'chadi
  await block(true);
  await bot.handleUpdate({ update_id: ++n, message: { ...base(), migrate_to_chat_id: -100556 } } as never);
  calls = [];
  await command('/help', -100556);
  expect(calls).toEqual([]);
  expect((await db.query.groups.findFirst({ where: eq(schema.groups.id, -100556) }))?.isBlocked).toBe(true);
});

it('bloklangan guruh uchun to\'lov olinmaydi va kunlik tanga yechilmaydi', async () => {
  const { db, schema } = await import('../db/client');
  const ga = await import('../modules/groupAccess');
  const { changeCoins } = await import('../modules/coins');
  const { upsertUser, getUser } = await import('../modules/users');
  await upsertUser({ id: 72, first_name: 'Egasi' });
  await changeCoins({ userId: 72, amount: 10_000, reason: 'admin', idempotencyKey: 't72' });
  await db.insert(schema.groups).values({ id: -100557, title: 'X' });
  const l = await ga.activateCoinsPlan(72, { groupId: -100557 });
  const coins = (await getUser(72))!.coins;
  await block(true, -100557);
  await ga.chargeDailyLicenses(undefined, new Date(Date.now() + 86400_000));
  expect((await getUser(72))!.coins).toBe(coins);
  await expect(ga.activateCoinsPlan(72, { groupId: -100557 })).rejects.toThrow(/bloklangan/);
  expect(await ga.validateLicensePurchase(72, l.id, 1)).toMatch(/bloklangan/);
  await block(false, -100557);
  await ga.chargeDailyLicenses(undefined, new Date(Date.now() + 86400_000));
  expect((await getUser(72))!.coins).toBeLessThan(coins);
});
