import { and, eq, sql, count } from 'drizzle-orm';
import {
  applyGameToProgress, isReferralQualified, REFERRAL_MILESTONES, REFERRAL_MIN_GAMES, REFERRAL_MIN_SECONDS, type GameEndReason,
} from '@bilimdon/shared';
import { env } from '../config/env';
import { tgApi } from './telegramApi';
import { db, schema } from '../db/client';
import { changeCoins } from './coins';
import { addPremiumDays } from './users';
import { getSetting } from './settings';

/** Bot orqali xabar (testda almashtiriladi; token bo'lmasa jim) */
export const referralNotify = {
  send: async (chatId: number, text: string): Promise<void> => {
    if (!env.BOT_TOKEN) return;
    await tgApi.sendMessage(chatId, text, { parse_mode: 'HTML' }).catch(() => {});
  },
};
const esc = (t: string) => t.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!);

/** Taklif qilinishi mumkinmi: hali hech kim taklif qilmagan va hali birorta o'yin o'ynamagan (xp = 0) */
export const canBeReferred = (u: { referredBy: number | null; xp: number }) => u.referredBy == null && u.xp === 0;

/**
 * Referalni ro'yxatga olish. Do'st hali O'YNAMAGAN bo'lishi kerak (xp = 0) — bot bor guruhda shunchaki
 * yozgan yoki botni ochib ko'rgan odam ham hisoblanadi, lekin allaqachon o'ynab yurgan akkaunt "qayta taklif" qilinmaydi.
 * O'zini taklif qilish va A→B→A tsikli rad etiladi. Bonus baribir do'st 3 ta o'yin o'ynagandan keyin beriladi.
 */
export async function registerReferral(referrerId: number, referredId: number) {
  if (referrerId === referredId) return { ok: false as const, reason: 'self' };
  const [referrer, referred] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.id, referrerId) }),
    db.query.users.findFirst({ where: eq(schema.users.id, referredId) }),
  ]);
  if (!referrer || referrer.isBanned) return { ok: false as const, reason: 'no_referrer' };
  if (!referred || !canBeReferred(referred)) return { ok: false as const, reason: 'not_eligible' };
  // tsikl: A -> B -> A
  if (referrer.referredBy === referredId) return { ok: false as const, reason: 'cycle' };
  const ins = await db.insert(schema.referrals).values({ referrerId, referredId }).onConflictDoNothing().returning();
  if (!ins.length) return { ok: false as const, reason: 'exists' };
  await db.update(schema.users).set({ referredBy: referrerId }).where(eq(schema.users.id, referredId));
  await referralNotify.send(referrerId,
    `🤝 <b>${esc(referred.firstName || "Do'stingiz")}</b> havolangiz orqali qo'shildi!\n`
    + `U ${REFERRAL_MIN_GAMES} ta o'yinni oxirigacha o'ynagach (jami ${REFERRAL_MIN_SECONDS / 60} daqiqa) sizga bonus tushadi.`);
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

  // Milestone mukofotlari (3 / 5 do'st). ">=" va idempotent kalit: ikki do'st bir vaqtda faollashib
  // sanoq 2 dan 4 ga sakrasa ham 3-do'st mukofoti o'tkazib yuborilmaydi, ikki marta ham berilmaydi.
  const [{ n }] = await db.select({ n: count() }).from(schema.referrals)
    .where(and(eq(schema.referrals.referrerId, ref.referrerId), eq(schema.referrals.status, 'qualified')));
  const got: string[] = [];
  for (const milestone of REFERRAL_MILESTONES.filter((x) => Number(n) >= x.friends)) {
    const key = `ref_ms:${ref.referrerId}:${milestone.friends}`;
    const res = await changeCoins({ userId: ref.referrerId, amount: milestone.reward.coins, reason: 'milestone', refType: 'referral_milestone', refId: String(milestone.friends), idempotencyKey: key });
    if (res.applied) {
      got.push(milestone.title);
      if (milestone.reward.premiumDays) await addPremiumDays(ref.referrerId, milestone.reward.premiumDays);
      if (milestone.reward.item) {
        await db.insert(schema.userItems).values({ userId: ref.referrerId, itemId: milestone.reward.item })
          .onConflictDoUpdate({ target: [schema.userItems.userId, schema.userItems.itemId], set: { quantity: sql`${schema.userItems.quantity} + 1` } });
      }
    }
  }
  const friend = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  await referralNotify.send(ref.referrerId,
    `🎉 <b>${esc(friend?.firstName || "Do'stingiz")}</b> faollashdi: <b>+${referralRewardCoins}</b> tanga hisobingizga tushdi!`
    + `\nFaol do'stlar: ${n}` + got.map((t) => `\n🎁 Bonus: ${esc(t)}`).join(''));
  const milestone = got.length ? { title: got[got.length - 1] } : null;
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
