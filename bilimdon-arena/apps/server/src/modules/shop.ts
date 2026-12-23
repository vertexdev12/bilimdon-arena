/** Do'kon: tangaga sotib olish, taqish/yechish, sarflanadigan buyumlar. Hammasi serverda tekshiriladi. */
import { and, eq, gt, sql } from 'drizzle-orm';
import { BADGES, FRAMES, skinById } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { InsufficientCoinsError } from './coins';

export class ShopError extends Error { statusCode = 400; }

const CONSUMABLE = (category: string) => category === 'boost';

/**
 * Sotib olish — bitta tranzaksiyada: egalik tekshiruvi, tanga yechish, buyumni berish.
 * Parallel ikki so'rov bir buyumni ikki marta sotib ololmaydi (qator qulflanadi).
 */
export async function buyItem(userId: number, itemId: string) {
  const item = await db.query.shopItems.findFirst({ where: and(eq(schema.shopItems.id, itemId), eq(schema.shopItems.isActive, true)) });
  if (!item?.priceCoins) throw new ShopError('Bu mahsulot tangaga sotilmaydi');
  const price = item.priceCoins;
  return db.transaction(async (tx) => {
    // foydalanuvchi qatorini qulflash — shu foydalanuvchining xaridlari navbat bilan bajariladi
    const [u] = await tx.select({ coins: schema.users.coins }).from(schema.users).where(eq(schema.users.id, userId)).for('update');
    if (!u) throw new ShopError('Foydalanuvchi topilmadi');
    const own = await tx.query.userItems.findFirst({ where: and(eq(schema.userItems.userId, userId), eq(schema.userItems.itemId, itemId)) });
    if (own && own.quantity > 0 && !CONSUMABLE(item.category)) throw new ShopError('Sizda allaqachon bor');
    if (u.coins < price) throw new InsufficientCoinsError();
    const [row] = await tx.update(schema.users).set({ coins: sql`${schema.users.coins} - ${price}` }).where(eq(schema.users.id, userId)).returning({ coins: schema.users.coins });
    await tx.insert(schema.coinTransactions).values({ userId, amount: -price, balanceAfter: row!.coins, reason: 'purchase', refType: 'shop_item', refId: itemId });
    await tx.insert(schema.userItems).values({ userId, itemId })
      .onConflictDoUpdate({ target: [schema.userItems.userId, schema.userItems.itemId], set: { quantity: sql`${schema.userItems.quantity} + 1` } });
    return { coins: row!.coins };
  });
}

/** Taqish (on=true) yoki yechish. Faqat o'ziga tegishli buyum. */
export async function equipItem(userId: number, itemId: string, on: boolean) {
  const own = await db.query.userItems.findFirst({ where: and(eq(schema.userItems.userId, userId), eq(schema.userItems.itemId, itemId), gt(schema.userItems.quantity, 0)) });
  if (!own) throw new ShopError("Bu buyum sizda yo'q");
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  if (!u) throw new ShopError('Foydalanuvchi topilmadi');
  if ((FRAMES as readonly string[]).includes(itemId)) {
    await db.update(schema.users).set({ equippedFrame: on ? itemId : null }).where(eq(schema.users.id, userId));
  } else if (BADGES[itemId]) {
    await db.update(schema.users).set({ equippedBadge: on ? itemId : null }).where(eq(schema.users.id, userId));
  } else {
    const skin = skinById(itemId);
    const item = await db.query.shopItems.findFirst({ where: eq(schema.shopItems.id, itemId) });
    if (!skin || !item?.gameSlug) throw new ShopError('Bu buyumni taqib bo\'lmaydi');
    const skins = { ...u.skins };
    if (on) skins[item.gameSlug] = itemId; else delete skins[item.gameSlug];
    await db.update(schema.users).set({ skins }).where(eq(schema.users.id, userId));
  }
  const fresh = (await db.query.users.findFirst({ where: eq(schema.users.id, userId) }))!;
  return { frame: fresh.equippedFrame, badge: fresh.equippedBadge, skins: fresh.skins };
}

/** Sarflanadigan buyumdan bittasini ishlatadi. false — qolmagan. */
export async function consumeItem(userId: number, itemId: string, tx: Pick<typeof db, 'update'> = db): Promise<boolean> {
  const [row] = await tx.update(schema.userItems).set({ quantity: sql`${schema.userItems.quantity} - 1` })
    .where(and(eq(schema.userItems.userId, userId), eq(schema.userItems.itemId, itemId), gt(schema.userItems.quantity, 0)))
    .returning({ q: schema.userItems.quantity });
  return !!row;
}

export async function itemCount(userId: number, itemId: string) {
  const r = await db.query.userItems.findFirst({ where: and(eq(schema.userItems.userId, userId), eq(schema.userItems.itemId, itemId)) });
  return r?.quantity ?? 0;
}
