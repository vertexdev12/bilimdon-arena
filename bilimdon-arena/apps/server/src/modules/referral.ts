import { and, eq, sql, count } from 'drizzle-orm';
import {
  applyGameToProgress, isReferralQualified, REFERRAL_MILESTONES, type GameEndReason,
} from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { changeCoins } from './coins';
import { addPremiumDays } from './users';
import { getSetting } from './settings';

/**
 * Referalni ro'yxatga olish. Faqat YANGI foydalanuvchi (birinchi kirish) uchun ishlaydi —
 * mavjud akkauntlar "qayta taklif" qilinmaydi. O'zini taklif qilish rad etiladi.
 */
export async function registerReferral(referrerId: number, referredId: number, isNewUser: boolean) {
  if (!isNewUser || referrerId === referredId) return { ok: false as const, reason: 'not_eligible' };
  const referrer = await db.query.users.findFirst({ where: eq(schema.users.id, referrerId) });
  if (!referrer || referrer.isBanned) return { ok: false as const, reason: 'no_referrer' };
  // tsikl: A -> B -> A
  if (referrer.referredBy === referredId) return { ok: false as const, reason: 'cycle' };
  await db.insert(schema.referrals).values({ referrerId, referredId }).onConflictDoNothing();
  await db.update(schema.users).set({ referredBy: referrerId }).where(eq(schema.users.id, referredId));
  return { ok: true as const };
}

/**
 * Har bir o'yin tugaganda chaqiriladi (natija serverda hisoblanadi).
 * Taklif qilingan do'st 3 ta to'liq o'yin + 3 daqiqa o'ynamaguncha bonus berilmaydi.
 */
export async function onGameFinishedForReferral(userId: number, reason: GameEndReason, durationSec: number) {
  const ref = await db.query.referrals.findFirst({ where: and(eq(schema.referrals.referredId, userId), eq(schema.referrals.status, 'pending')) });
  if (!ref) return null;
  const next = applyGameToProgress({ qualifiedGames: ref.qualifiedGames, playSeconds: ref.playSeconds }, reason, durationSec);
  if (next.qualifiedGames === ref.qualifiedGames) return null;

  if (!isReferralQualified(next)) {
    await db.update(schema.referrals).set(next).where(eq(schema.referrals.id, ref.id));
    return { qualified: false, ...next };
  }

  // Shartli UPDATE — parallel chaqiruvlarda faqat bittasi "qualified" qiladi
  const [won] = await db.update(schema.referrals)
    .set({ ...next, status: 'qualified', qualifiedAt: new Date() })
    .where(and(eq(schema.referrals.id, ref.id), eq(schema.referrals.status, 'pending')))
    .returning();
  if (!won) return null;

  const { referralRewardCoins } = await getSetting('economy');
  await changeCoins({ userId: ref.referrerId, amount: referralRewardCoins, reason: 'referral', refType: 'referral', refId: String(ref.id), idempotencyKey: `ref:${ref.id}` });

  // Milestone mukofotlari (3 / 5 do'st)
  const [{ n }] = await db.select({ n: count() }).from(schema.referrals)
    .where(and(eq(schema.referrals.referrerId, ref.referrerId), eq(schema.referrals.status, 'qualified')));
  const milestone = REFERRAL_MILESTONES.find((m) => m.friends === Number(n));
  if (milestone) {
    const key = `ref_ms:${ref.referrerId}:${milestone.friends}`;
    const res = await changeCoins({ userId: ref.referrerId, amount: milestone.reward.coins, reason: 'milestone', refType: 'referral_milestone', refId: String(milestone.friends), idempotencyKey: key });
    if (res.applied) {
      if (milestone.reward.premiumDays) await addPremiumDays(ref.referrerId, milestone.reward.premiumDays);
      if (milestone.reward.item) {
        await db.insert(schema.userItems).values({ userId: ref.referrerId, itemId: milestone.reward.item })
          .onConflictDoUpdate({ target: [schema.userItems.userId, schema.userItems.itemId], set: { quantity: sql`${schema.userItems.quantity} + 1` } });
      }
    }
  }
  return { qualified: true, referrerId: ref.referrerId, milestone: milestone?.title ?? null };
}

export async function referralStats(userId: number) {
  const rows = await db.select().from(schema.referrals).where(eq(schema.referrals.referrerId, userId));
  return {
    invited: rows.length,
    qualified: rows.filter((r) => r.status === 'qualified').length,
    pending: rows.filter((r) => r.status === 'pending').map((r) => ({ games: r.qualifiedGames, seconds: r.playSeconds })),
    milestones: REFERRAL_MILESTONES,
  };
}
