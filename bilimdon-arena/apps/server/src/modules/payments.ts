/**
 * Telegram Stars (XTR) to'lovlari.
 * Oqim: createInvoiceLink (Mini App -> WebApp.openInvoice) yoki sendInvoice (chatda)
 *   -> pre_checkout_query (narx/mahsulotni tekshirish, 10 soniya ichida javob)
 *   -> message.successful_payment (idempotent: telegram_payment_charge_id unique)
 * Raqamli tovarlar uchun Telegram faqat Stars'ni talab qiladi; provider_token bo'sh qoldiriladi.
 */
import { eq } from 'drizzle-orm';
import type { Api } from 'grammy';
import type { SuccessfulPayment } from 'grammy/types';
import { db, schema } from '../db/client';
import { changeCoins } from './coins';
import { addPremiumDays, getUser } from './users';
import { getSetting } from './settings';
import { GROUP_SKU, LICENSE_SKU, extendGroup, fulfillLicensePurchase, validateLicensePurchase } from './groupAccess';
import { TOURNAMENT_SKU, fulfillTournamentPurchase, tournamentProduct, tournamentSku, validateTournamentPurchase } from './tournaments';

export interface StarsProduct {
  sku: string;
  title: string;
  description: string;
  stars: number;
  coins?: number;
  premiumDays?: number;
  /** oylik obuna (Bot API subscription_period = 30 kun) */
  recurring?: boolean;
  giftable?: boolean;
}

export async function getStarsProducts(): Promise<StarsProduct[]> {
  const { premiumMonthlyStars } = await getSetting('economy');
  const fromShop = await db.select().from(schema.shopItems).where(eq(schema.shopItems.isActive, true));
  const packs: StarsProduct[] = fromShop
    .filter((i) => i.priceStars && (i.category === 'coins'))
    .map((i) => ({ sku: i.id, title: i.title, description: i.description ?? i.title, stars: i.priceStars!, coins: (i.payload as { coins?: number }).coins }));
  return [
    ...packs,
    { sku: 'premium_month', title: 'Bilimdon Premium (1 oy)', description: 'Batafsil statistika, cheksiz shaxsiy testlar, VIP belgi', stars: premiumMonthlyStars, premiumDays: 30, recurring: true },
    { sku: 'premium_gift_month', title: 'Premium sovg\'a (1 oy)', description: 'Do\'stingizga 30 kunlik Premium', stars: premiumMonthlyStars, premiumDays: 30, giftable: true },
  ];
}

/** payload: <sku>:<buyerId>[:<giftToId>] — 128 baytdan oshmaydi */
const makePayload = (sku: string, buyer: number, giftTo?: number) => [sku, buyer, giftTo].filter((x) => x !== undefined).join(':');
function parsePayload(p: string) {
  const [sku, buyer, giftTo] = p.split(':');
  return { sku: sku!, buyerId: Number(buyer), giftToId: giftTo ? Number(giftTo) : undefined };
}

export async function createStarsInvoiceLink(api: Api, buyerId: number, sku: string, giftToId?: number) {
  const product = (await getStarsProducts()).find((p) => p.sku === sku);
  if (!product) throw new Error('Mahsulot topilmadi');
  if (giftToId && !product.giftable) throw new Error('Bu mahsulotni sovg\'a qilib bo\'lmaydi');
  if (giftToId && (giftToId === buyerId || !(await getUser(giftToId)))) throw new Error("Sovg'a oluvchi topilmadi — u avval botga /start yozishi kerak");
  return api.createInvoiceLink(
    product.title, product.description, makePayload(sku, buyerId, giftToId), '', 'XTR',
    [{ label: product.title, amount: product.stars }],
    product.recurring ? { subscription_period: 2592000 } : undefined,
  );
}

/** Turnirga kirish chiptasi (narxni admin belgilaydi) */
export async function createTournamentInvoiceLink(api: Api, buyerId: number, tournamentId: number) {
  const p = await tournamentProduct(tournamentSku(tournamentId));
  if (!p) throw new Error('Turnir topilmadi yoki bepul');
  const err = await validateTournamentPurchase(tournamentSku(tournamentId), buyerId, p.stars);
  if (err) throw new Error(err);
  return api.createInvoiceLink(p.title, p.description, makePayload(tournamentSku(tournamentId), buyerId), '', 'XTR', [{ label: p.title, amount: p.stars }]);
}

export async function sendStarsInvoice(api: Api, chatId: number, buyerId: number, sku: string) {
  const product = (await getStarsProducts()).find((p) => p.sku === sku);
  if (!product) throw new Error('Mahsulot topilmadi');
  return api.sendInvoice(chatId, product.title, product.description, makePayload(sku, buyerId), 'XTR', [{ label: product.title, amount: product.stars }]);
}

/** pre_checkout_query: narx o'zgarmaganini va mahsulot mavjudligini tekshiradi. */
export async function validatePreCheckout(payload: string, totalAmount: number, currency: string, fromId: number): Promise<string | null> {
  if (currency !== 'XTR') return 'Faqat Telegram Stars qabul qilinadi';
  const { sku, buyerId, giftToId } = parsePayload(payload);
  if (buyerId !== fromId) return 'To\'lovchi mos emas';
  if (sku === LICENSE_SKU) return giftToId ? validateLicensePurchase(fromId, giftToId, totalAmount) : 'Litsenziya topilmadi';
  if (giftToId && sku !== GROUP_SKU && !(await getUser(giftToId))) return "Sovg'a oluvchi topilmadi";
  if (TOURNAMENT_SKU.test(sku)) return validateTournamentPurchase(sku, fromId, totalAmount);
  if (sku === GROUP_SKU) {
    if (!giftToId || !(await db.query.groups.findFirst({ where: eq(schema.groups.id, giftToId) }))) return 'Guruh topilmadi';
    const { monthlyStars } = await getSetting('groupAccess');
    return monthlyStars === totalAmount ? null : "Narx o'zgargan, qaytadan urinib ko'ring";
  }
  const product = (await getStarsProducts()).find((p) => p.sku === sku);
  if (!product) return 'Mahsulot endi mavjud emas';
  if (product.stars !== totalAmount) return 'Narx o\'zgargan, qaytadan urinib ko\'ring';
  return null;
}

/** Mahsulotni berib bo'lmadi — to'lov qaytarilishi kerak (bot handler refundStarPayment qiladi) */
export class RefundNeededError extends Error {}

/**
 * successful_payment: mahsulotni BERISH. Takroriy update kelsa ham ikki marta berilmaydi.
 * Berish muvaffaqiyatsiz bo'lsa xato otiladi — chaqiruvchi Stars'ni qaytaradi (refundFailedPayment).
 */
export async function fulfillPayment(fromId: number, sp: SuccessfulPayment) {
  const { sku, buyerId, giftToId } = parsePayload(sp.invoice_payload);
  if (TOURNAMENT_SKU.test(sku)) {
    const inserted = await db.insert(schema.payments).values({
      userId: fromId, telegramChargeId: sp.telegram_payment_charge_id, payload: sp.invoice_payload, product: sku, stars: sp.total_amount,
    }).onConflictDoNothing().returning();
    if (!inserted.length) return { duplicate: true, product: undefined };
    const t = await fulfillTournamentPurchase(sku, buyerId, sp.telegram_payment_charge_id);
    if (!t) throw new RefundNeededError("Turnir yopilgan yoki bekor qilingan");
    return { duplicate: false, product: t ? { sku, title: t.title, description: t.description, stars: t.stars } : undefined, target: buyerId, tournamentId: t?.t.id };
  }
  if (sku === LICENSE_SKU && giftToId) {
    // botni o'z guruhida ishlatish (oylik yangilanishlar ham shu yerga keladi — har biri +30 kun)
    const inserted = await db.insert(schema.payments).values({
      userId: fromId, telegramChargeId: sp.telegram_payment_charge_id, payload: sp.invoice_payload, product: sku, stars: sp.total_amount,
      isRecurring: !!sp.is_recurring, subscriptionExpiresAt: sp.subscription_expiration_date ? new Date(sp.subscription_expiration_date * 1000) : null,
    }).onConflictDoNothing().returning();
    if (!inserted.length) return { duplicate: true, product: undefined };
    const l = await fulfillLicensePurchase(giftToId);
    if (!l) throw new RefundNeededError('Litsenziya topilmadi');
    return { duplicate: false, product: { sku, title: 'Botni guruhingizda ishlatish', description: '', stars: sp.total_amount }, target: buyerId, license: l };
  }
  if (sku === GROUP_SKU && giftToId) {
    // guruh obunasi (oylik yangilanishlar ham shu yerga keladi — har biri +30 kun)
    const inserted = await db.insert(schema.payments).values({
      userId: fromId, telegramChargeId: sp.telegram_payment_charge_id, payload: sp.invoice_payload, product: sku, stars: sp.total_amount,
      isRecurring: !!sp.is_recurring, subscriptionExpiresAt: sp.subscription_expiration_date ? new Date(sp.subscription_expiration_date * 1000) : null,
    }).onConflictDoNothing().returning();
    if (!inserted.length) return { duplicate: true, product: undefined };
    const g = await extendGroup(giftToId, 30);
    return { duplicate: false, product: { sku, title: `Guruh obunasi: ${g?.title ?? ''}`, description: '', stars: sp.total_amount }, target: buyerId, groupId: giftToId, paidUntil: g?.paidUntil ?? null };
  }
  const product = (await getStarsProducts()).find((p) => p.sku === sku);
  const inserted = await db.insert(schema.payments).values({
    userId: fromId, telegramChargeId: sp.telegram_payment_charge_id, payload: sp.invoice_payload, product: sku,
    stars: sp.total_amount, isRecurring: !!sp.is_recurring,
    subscriptionExpiresAt: sp.subscription_expiration_date ? new Date(sp.subscription_expiration_date * 1000) : null,
  }).onConflictDoNothing().returning();
  if (!inserted.length) return { duplicate: true, product };
  if (!product) throw new RefundNeededError('Mahsulot endi mavjud emas');

  const target = giftToId ?? buyerId;
  if (product.coins) {
    await changeCoins({ userId: target, amount: product.coins, reason: 'stars_topup', refType: 'payment', refId: sp.telegram_payment_charge_id, idempotencyKey: `pay:${sp.telegram_payment_charge_id}` });
  }
  if (product.premiumDays) await addPremiumDays(target, product.premiumDays);
  return { duplicate: false, product, target };
}

/**
 * Mahsulot berilmagan to'lovni qaytarish: foydalanuvchi pul to'lab hech narsa olmay qolmasin.
 * To'lov yozuvi bo'lsa "refunded" deb belgilanadi (takroriy update qayta bermasin).
 */
export async function refundFailedPayment(api: Api, userId: number, sp: SuccessfulPayment) {
  await api.refundStarPayment(userId, sp.telegram_payment_charge_id);
  const upd = await db.update(schema.payments).set({ status: 'refunded' }).where(eq(schema.payments.telegramChargeId, sp.telegram_payment_charge_id)).returning();
  if (!upd.length) {
    await db.insert(schema.payments).values({
      userId, telegramChargeId: sp.telegram_payment_charge_id, payload: sp.invoice_payload, product: sp.invoice_payload.split(':')[0]!, stars: sp.total_amount, status: 'refunded',
    }).onConflictDoNothing();
  }
}

/** Admin: Stars'ni qaytarish (refundStarPayment) */
export async function refundPayment(api: Api, chargeId: string) {
  const pay = await db.query.payments.findFirst({ where: eq(schema.payments.telegramChargeId, chargeId) });
  if (!pay) throw new Error('To\'lov topilmadi');
  await api.refundStarPayment(pay.userId, chargeId);
  await db.update(schema.payments).set({ status: 'refunded' }).where(eq(schema.payments.id, pay.id));
}
