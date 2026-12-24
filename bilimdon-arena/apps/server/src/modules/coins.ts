import { and, eq, gte, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';

export class InsufficientCoinsError extends Error {
  constructor() { super('Tangalar yetarli emas'); }
}

/**
 * Balansni o'zgartirishning YAGONA yo'li. Atomar: balans va ledger bitta tranzaksiyada.
 * idempotencyKey bir xil bo'lsa ikkinchi marta yozilmaydi (to'lov/referal qayta kelishi xavfsiz).
 */
export async function changeCoins(opts: {
  userId: number;
  amount: number;
  reason: string;
  refType?: string;
  refId?: string;
  idempotencyKey?: string;
}): Promise<{ balance: number; applied: boolean }> {
  const { userId, amount, reason, refType, refId, idempotencyKey } = opts;
  if (!Number.isInteger(amount) || amount === 0) throw new Error('amount butun va 0 dan farqli bo\'lishi kerak');

  try {
    return await applyCoins(opts);
  } catch (e) {
    // Bir xil kalit bilan ikki parallel so'rov: ikkalasi ham "takror yo'q" deb ko'radi, ikkinchisi unique xatoga uriladi
    // (tranzaksiya to'liq bekor bo'ladi — balans o'zgarmaydi). Bu xato emas: "allaqachon berilgan" deb qaytaramiz.
    if (idempotencyKey && isUniqueViolation(e)) {
      const dup = await db.query.coinTransactions.findFirst({ where: eq(schema.coinTransactions.idempotencyKey, idempotencyKey) });
      if (dup) return { balance: dup.balanceAfter, applied: false };
    }
    throw e;
  }
}

/** Postgres 23505 (unique_violation) — drizzle xatoni `cause` ichiga o'raydi */
function isUniqueViolation(e: unknown): boolean {
  for (let x = e as { code?: string; cause?: unknown } | undefined, i = 0; x && i < 4; x = x.cause as typeof x, i++) {
    if (x.code === '23505') return true;
  }
  return false;
}

async function applyCoins(opts: Parameters<typeof changeCoins>[0]): Promise<{ balance: number; applied: boolean }> {
  const { userId, amount, reason, refType, refId, idempotencyKey } = opts;
  return db.transaction(async (tx) => {
    if (idempotencyKey) {
      const dup = await tx.query.coinTransactions.findFirst({ where: eq(schema.coinTransactions.idempotencyKey, idempotencyKey) });
      if (dup) return { balance: dup.balanceAfter, applied: false };
    }
    const where = amount < 0
      ? and(eq(schema.users.id, userId), gte(schema.users.coins, -amount))
      : eq(schema.users.id, userId);
    const [row] = await tx.update(schema.users)
      .set({ coins: sql`${schema.users.coins} + ${amount}` })
      .where(where)
      .returning({ coins: schema.users.coins });
    if (!row) throw new InsufficientCoinsError();
    await tx.insert(schema.coinTransactions).values({
      userId, amount, balanceAfter: row.coins, reason, refType, refId, idempotencyKey,
    });
    return { balance: row.coins, applied: true };
  });
}
