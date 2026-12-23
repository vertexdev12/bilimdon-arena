/**
 * Guruh obunasi: admin yoqsa, guruhda o'yin boshlash uchun oylik Stars to'lovi kerak.
 * Istalgan guruh a'zosi to'lashi mumkin. Admin ba'zi guruhlarga bepul kirish beradi (isFree).
 */
import { eq, sql } from 'drizzle-orm';
import type { Api } from 'grammy';
import { db, schema } from '../db/client';
import { getSetting } from './settings';

export interface GroupAccess {
  ok: boolean;
  /** free — admin bergan; paid — to'langan; trial — sinov; off — obuna talab qilinmaydi */
  kind: 'off' | 'free' | 'paid' | 'trial' | 'expired';
  until: Date | null;
  price: number;
}

const cache = new Map<number, { v: GroupAccess; at: number }>();
const TTL = 60_000;
export const invalidateGroupAccess = (chatId: number) => { cache.delete(chatId); };

export async function groupAccess(chatId: number): Promise<GroupAccess> {
  const cfg = await getSetting('groupAccess');
  if (!cfg.enabled) return { ok: true, kind: 'off', until: null, price: cfg.monthlyStars };
  const c = cache.get(chatId);
  if (c && Date.now() - c.at < TTL) return c.v;
  const g = await db.query.groups.findFirst({ where: eq(schema.groups.id, chatId) });
  const now = Date.now();
  let v: GroupAccess;
  if (g?.isFree) v = { ok: true, kind: 'free', until: null, price: cfg.monthlyStars };
  else if (g?.paidUntil && g.paidUntil.getTime() > now) v = { ok: true, kind: 'paid', until: g.paidUntil, price: cfg.monthlyStars };
  else {
    const trialEnd = new Date((g?.createdAt?.getTime() ?? now) + cfg.trialDays * 86400_000);
    v = trialEnd.getTime() > now
      ? { ok: true, kind: 'trial', until: trialEnd, price: cfg.monthlyStars }
      : { ok: false, kind: 'expired', until: g?.paidUntil ?? trialEnd, price: cfg.monthlyStars };
  }
  if (cache.size > 20_000) cache.clear();
  cache.set(chatId, { v, at: now });
  return v;
}

export async function setGroupFree(chatId: number, isFree: boolean, title = 'Guruh') {
  await db.insert(schema.groups).values({ id: chatId, title, isFree }).onConflictDoUpdate({ target: schema.groups.id, set: { isFree } });
  invalidateGroupAccess(chatId);
}

/** To'lov yoki admin: guruh obunasini `days` kunga uzaytiradi */
export async function extendGroup(chatId: number, days: number) {
  const [g] = await db.update(schema.groups).set({
    paidUntil: sql`greatest(coalesce(${schema.groups.paidUntil}, now()), now()) + (${days} || ' days')::interval`,
  }).where(eq(schema.groups.id, chatId)).returning();
  invalidateGroupAccess(chatId);
  return g ?? null;
}

export const GROUP_SKU = 'group_month';

/** Guruh obunasi uchun Stars havolasi (oylik avtomatik yangilanadigan obuna) */
export async function createGroupInvoiceLink(api: Api, buyerId: number, chatId: number) {
  const g = await db.query.groups.findFirst({ where: eq(schema.groups.id, chatId) });
  if (!g) throw new Error('Guruh topilmadi — avval botni guruhga qo\'shing');
  const { monthlyStars } = await getSetting('groupAccess');
  return api.createInvoiceLink(
    `Guruh obunasi: ${g.title}`.slice(0, 32), `«${g.title}» guruhida 30 kun cheksiz o'yinlar`.slice(0, 255),
    `${GROUP_SKU}:${buyerId}:${chatId}`, '', 'XTR', [{ label: '30 kun', amount: monthlyStars }], { subscription_period: 2592000 },
  );
}

export const fmtDate = (d: Date) => d.toLocaleDateString('uz', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric' });
