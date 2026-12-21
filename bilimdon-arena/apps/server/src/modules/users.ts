import { eq, sql } from 'drizzle-orm';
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

/** Foydalanuvchini yaratadi/yangilaydi. `created` — birinchi marta kelganmi (referal uchun muhim). */
export async function upsertUser(u: TgUserLike): Promise<{ user: typeof schema.users.$inferSelect; created: boolean }> {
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

/** Kunlik streak: kecha faol bo'lgan bo'lsa +1, aks holda 1 ga tushadi. */
export async function touchDailyStreak(userId: number) {
  const today = dailyKey();
  const yesterday = dailyKey(new Date(Date.now() - 86400_000));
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
