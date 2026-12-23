import { and, eq, gt, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { dailyKey } from '@bilimdon/shared';

export interface TgUserLike {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
}

type UserRow = typeof schema.users.$inferSelect;
/**
 * Katta guruhlarda har xabarda bazaga yozmaslik uchun: bir xil ma'lumot 60 soniya ichida qayta kelsa
 * keshdagi foydalanuvchi qaytariladi. Balans/ban o'zgarganda invalidateUser chaqiriladi.
 */
const USER_TTL = 60_000;
const userCache = new Map<number, { user: UserRow; sig: string; at: number }>();
export const invalidateUser = (id: number) => { userCache.delete(id); };
const sigOf = (u: TgUserLike) => [u.username, u.first_name, u.last_name, u.language_code, u.is_premium ? 1 : 0, u.photo_url].join('\u0001');

/** Foydalanuvchini yaratadi/yangilaydi. `created` — birinchi marta kelganmi (referal uchun muhim). */
export async function upsertUser(u: TgUserLike, opts: { fresh?: boolean } = {}): Promise<{ user: UserRow; created: boolean }> {
  const sig = sigOf(u);
  const c = userCache.get(u.id);
  if (!opts.fresh && c && c.sig === sig && Date.now() - c.at < USER_TTL) return { user: c.user, created: false };
  const res = await upsertUserDb(u);
  if (userCache.size > 50_000) userCache.clear();
  userCache.set(u.id, { user: res.user, sig, at: Date.now() });
  return res;
}

async function upsertUserDb(u: TgUserLike): Promise<{ user: UserRow; created: boolean }> {
  const existing = await db.query.users.findFirst({ where: eq(schema.users.id, u.id) });
  const patch = {
    username: u.username ?? null,
    firstName: u.first_name ?? '',
    lastName: u.last_name ?? null,
    languageCode: u.language_code ?? null,
    isTgPremium: !!u.is_premium,
    lastSeenAt: new Date(),
    ...(u.photo_url ? { photoUrl: u.photo_url } : {}),
  };
  if (existing) {
    const [user] = await db.update(schema.users).set(patch).where(eq(schema.users.id, u.id)).returning();
    return { user: user!, created: false };
  }
  const [user] = await db.insert(schema.users).values({ id: u.id, ...patch })
    .onConflictDoUpdate({ target: schema.users.id, set: patch }).returning();
  return { user: user!, created: true };
}

export const getUser = (id: number) => db.query.users.findFirst({ where: eq(schema.users.id, id) });

export const hasAppPremium = (u: { premiumUntil: Date | null }) => !!u.premiumUntil && u.premiumUntil.getTime() > Date.now();

/**
 * Kunlik streak: kecha faol bo'lgan bo'lsa +1, aks holda 1 ga tushadi.
 * «Seriya himoyasi» bo'lsa va faqat bitta kun o'tkazib yuborilgan bo'lsa — himoya sarflanadi, seriya davom etadi.
 */
export async function touchDailyStreak(userId: number) {
  const today = dailyKey();
  const yesterday = dailyKey(new Date(Date.now() - 86400_000));
  const dayBefore = dailyKey(new Date(Date.now() - 2 * 86400_000));
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { lastActiveDay: true, streakDays: true } });
  if (u && String(u.lastActiveDay ?? '').slice(0, 10) === dayBefore && u.streakDays > 0) {
    const [used] = await db.update(schema.userItems).set({ quantity: sql`${schema.userItems.quantity} - 1` })
      .where(and(eq(schema.userItems.userId, userId), eq(schema.userItems.itemId, 'boost_streak'), gt(schema.userItems.quantity, 0)))
      .returning({ q: schema.userItems.quantity });
    if (used) {
      await db.update(schema.users).set({ streakDays: sql`${schema.users.streakDays} + 1`, lastActiveDay: today }).where(eq(schema.users.id, userId));
      return;
    }
  }
  await db.update(schema.users).set({
    streakDays: sql`case when ${schema.users.lastActiveDay} = ${today}::date then ${schema.users.streakDays}
                         when ${schema.users.lastActiveDay} = ${yesterday}::date then ${schema.users.streakDays} + 1
                         else 1 end`,
    lastActiveDay: today,
  }).where(eq(schema.users.id, userId));
}

export async function addPremiumDays(userId: number, days: number) {
  await db.update(schema.users).set({
    premiumUntil: sql`greatest(coalesce(${schema.users.premiumUntil}, now()), now()) + (${days} || ' days')::interval`,
  }).where(eq(schema.users.id, userId));
}
