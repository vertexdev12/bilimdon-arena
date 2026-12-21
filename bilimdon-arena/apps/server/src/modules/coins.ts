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
