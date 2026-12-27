/**
 * Botni guruhda ishlatish (admin yoqsa):
 *  - foydalanuvchi O'Z guruhi uchun litsenziya oladi: oylik Stars obunasi YOKI kunlik tanga (har kuni 00:00 da yechiladi);
 *  - to'lagach botni guruhiga qo'shib admin qiladi — litsenziya shu guruhga ulanadi;
 *  - tanga yetmasa yoki Stars obunasi tugasa bot o'sha guruhda o'yin boshlamaydi.
 * Admin ba'zi guruhlarni bepul qiladi (isFree), yangi guruhlarga sinov kunlari beriladi.
 */
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Api } from 'grammy';
import { dailyKey } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { changeCoins, InsufficientCoinsError } from './coins';
import { getSetting } from './settings';

type License = typeof schema.groupLicenses.$inferSelect;

export interface GroupAccess {
  ok: boolean;
  /** off — talab qilinmaydi; free — admin bergan; paid — litsenziya/obuna faol; trial — sinov; expired — to'lov kerak; blocked — admin bloklagan */
  kind: 'off' | 'free' | 'paid' | 'trial' | 'expired' | 'blocked';
  until: Date | null;
  /** oylik Stars narxi */
  price: number;
  /** kunlik tanga narxi */
  dailyCoins: number;
  plan?: 'stars' | 'coins' | 'legacy';
  ownerId?: number;
}

export class LicenseError extends Error { statusCode = 400; }
const fail = (m: string): never => { throw new LicenseError(m); };

const cache = new Map<number, { v: GroupAccess; at: number }>();
const TTL = 60_000;
export const invalidateGroupAccess = (chatId: number) => { cache.delete(chatId); };

// ───────── Bloklangan guruhlar ─────────
const blockedCache = new Map<number, { v: boolean; at: number }>();

/** Guruhni admin bloklaganmi. Har xabarda chaqiriladi — natija 60 soniya xotirada turadi. */
export async function isGroupBlocked(chatId: number): Promise<boolean> {
  const c = blockedCache.get(chatId);
  if (c && Date.now() - c.at < TTL) return c.v;
  try {
    const g = await db.query.groups.findFirst({ where: eq(schema.groups.id, chatId), columns: { isBlocked: true } });
    const v = !!g?.isBlocked;
    if (blockedCache.size > 20_000) blockedCache.clear();
    blockedCache.set(chatId, { v, at: Date.now() });
    return v;
  } catch (e) {
    console.error('[group block]', chatId, e);
    return c?.v ?? false; // baza vaqtincha javob bermasa — oxirgi ma'lum holat
  }
}

/** Bloklanganda guruhdagi ketayotgan o'yinni to'xtatish — bot ishga tushganda ulanadi (sikl importlarsiz). */
let onGroupBlocked: (chatId: number) => Promise<unknown> = async () => {};
export const setGroupBlockedHandler = (fn: typeof onGroupBlocked) => { onGroupBlocked = fn; };

/** Admin: guruhni bloklash / blokdan chiqarish. null — guruh topilmadi. */
export async function setGroupBlocked(chatId: number, isBlocked: boolean) {
  const [g] = await db.update(schema.groups).set({ isBlocked }).where(eq(schema.groups.id, chatId)).returning();
  if (!g) return null;
  blockedCache.set(chatId, { v: isBlocked, at: Date.now() });
  invalidateGroupAccess(chatId);
  if (isBlocked) await onGroupBlocked(chatId).catch((e) => console.error('[group block]', chatId, e));
  return g;
}

const BLOCKED_TEXT = "Bu guruhda bot administrator tomonidan bloklangan";

/** Toshkent vaqti bilan keyingi 00:00 */
export function nextMidnight(now = new Date()): Date {
  return new Date(Date.parse(`${dailyKey(now)}T00:00:00+05:00`) + 86400_000);
}

/** Litsenziya hozir faolmi va qachongacha */
export function licenseState(l: Pick<License, 'plan' | 'paidUntil' | 'paidDay'>, now = new Date()): { active: boolean; until: Date | null } {
  if (l.plan === 'coins') {
    const active = l.paidDay === dailyKey(now);
    return { active, until: active ? nextMidnight(now) : null };
  }
  const active = !!l.paidUntil && l.paidUntil.getTime() > now.getTime();
  return { active, until: l.paidUntil ?? null };
}

export async function groupAccess(chatId: number): Promise<GroupAccess> {
  const cfg = await getSetting('groupAccess');
  const base = { price: cfg.monthlyStars, dailyCoins: cfg.dailyCoins };
  if (await isGroupBlocked(chatId)) return { ok: false, kind: 'blocked', until: null, ...base };
  if (!cfg.enabled) return { ok: true, kind: 'off', until: null, ...base };
  const now = new Date();
  const c = cache.get(chatId);
  // kesh yarim tundan o'tib ketmasin (tanga litsenziyasi 00:00 da tugaydi)
  if (c && now.getTime() - c.at < TTL && dailyKey(new Date(c.at)) === dailyKey(now)) return c.v;
  const [g, lic] = await Promise.all([
    db.query.groups.findFirst({ where: eq(schema.groups.id, chatId) }),
    db.query.groupLicenses.findFirst({ where: eq(schema.groupLicenses.groupId, chatId) }),
  ]);
  let v: GroupAccess;
  const ls = lic ? licenseState(lic, now) : null;
  if (g?.isFree) v = { ok: true, kind: 'free', until: null, ...base };
  else if (lic && ls?.active) v = { ok: true, kind: 'paid', until: ls.until, plan: lic.plan as 'stars' | 'coins', ownerId: lic.ownerId, ...base };
  else if (g?.paidUntil && g.paidUntil > now) v = { ok: true, kind: 'paid', until: g.paidUntil, plan: 'legacy', ...base };
  else {
    // sinov: guruh qo'shilgan yoki pullik rejim yoqilgan paytdan (qaysi keyin bo'lsa)
    const start = Math.max(g?.createdAt?.getTime() ?? now.getTime(), cfg.enabledAt ? Date.parse(cfg.enabledAt) || 0 : 0);
    const trialEnd = new Date(start + cfg.trialDays * 86400_000);
    v = trialEnd > now
      ? { ok: true, kind: 'trial', until: trialEnd, ...base }
      : { ok: false, kind: 'expired', until: ls?.until ?? g?.paidUntil ?? trialEnd, plan: lic?.plan as 'stars' | 'coins' | undefined, ownerId: lic?.ownerId, ...base };
  }
  if (cache.size > 20_000) cache.clear();
  cache.set(chatId, { v, at: now.getTime() });
  return v;
}

export async function setGroupFree(chatId: number, isFree: boolean, title = 'Guruh') {
  await db.insert(schema.groups).values({ id: chatId, title, isFree }).onConflictDoUpdate({ target: schema.groups.id, set: { isFree } });
  invalidateGroupAccess(chatId);
}

/**
 * Guruh supergroup'ga aylandi (eski ID → yangi ID): bepul belgisi, to'lov muddati, sinov boshlanishi va litsenziya ko'chiriladi.
 * Ikki marta chaqirilsa ham xavfsiz (Telegram ikkala chatga ham xabar yuboradi).
 */
export async function migrateGroup(fromId: number, toId: number, title?: string) {
  if (fromId === toId) return;
  await db.transaction(async (tx) => {
    const old = await tx.query.groups.findFirst({ where: eq(schema.groups.id, fromId) });
    if (!old) return;
    const cur = await tx.query.groups.findFirst({ where: eq(schema.groups.id, toId) });
    const createdAt = cur && cur.createdAt < old.createdAt ? cur.createdAt : old.createdAt;
    const paidUntil = [old.paidUntil, cur?.paidUntil].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null;
    const row = {
      title: title ?? cur?.title ?? old.title, username: cur?.username ?? old.username, isActive: true,
      isFree: old.isFree || !!cur?.isFree, isBlocked: old.isBlocked || !!cur?.isBlocked, paidUntil, addedBy: cur?.addedBy ?? old.addedBy, createdAt, settings: old.settings,
    };
    await tx.insert(schema.groups).values({ id: toId, ...row }).onConflictDoUpdate({ target: schema.groups.id, set: row });
    await tx.update(schema.groups).set({ isActive: false }).where(eq(schema.groups.id, fromId));
    const newHasLicense = await tx.query.groupLicenses.findFirst({ where: eq(schema.groupLicenses.groupId, toId) });
    if (!newHasLicense) await tx.update(schema.groupLicenses).set({ groupId: toId }).where(eq(schema.groupLicenses.groupId, fromId));
  });
  blockedCache.delete(fromId);
  blockedCache.delete(toId);
  invalidateGroupAccess(fromId);
  invalidateGroupAccess(toId);
}

/** Admin: guruhga `days` kun qo'shadi */
export async function extendGroup(chatId: number, days: number) {
  const [g] = await db.update(schema.groups).set({
    paidUntil: sql`greatest(coalesce(${schema.groups.paidUntil}, now()), now()) + (${days} || ' days')::interval`,
  }).where(eq(schema.groups.id, chatId)).returning();
  invalidateGroupAccess(chatId);
  return g ?? null;
}

/** Eski to'lov turi (guruh a'zosi to'lagan) — avvalgi obunalar yangilanishi uchun saqlanadi */
export const GROUP_SKU = 'group_month';
/** Litsenziya to'lovi: payload glic:<ownerId>:<licenseId> */
export const LICENSE_SKU = 'glic';

// ───────── Litsenziyalar ─────────

export interface LicenseView {
  id: number; plan: 'stars' | 'coins'; active: boolean; until: Date | null; autoRenew: boolean;
  /** keyingi to'lov: stars — obuna yangilanadigan sana; coins — keyingi 00:00 (avtomatik yechish yoqilgan bo'lsa) */
  nextPayment: Date | null;
  group: { id: number; title: string } | null;
}

export async function myLicenses(ownerId: number): Promise<LicenseView[]> {
  const rows = await db.select({ l: schema.groupLicenses, title: schema.groups.title })
    .from(schema.groupLicenses).leftJoin(schema.groups, eq(schema.groups.id, schema.groupLicenses.groupId))
    .where(eq(schema.groupLicenses.ownerId, ownerId)).orderBy(desc(schema.groupLicenses.id)).limit(20);
  return rows
    .filter(({ l }) => l.paidUntil || l.paidDay) // hech qachon to'lanmagan qoralamalar ko'rsatilmaydi
    .map(({ l, title }) => {
      const st = licenseState(l);
      return {
        id: l.id, plan: l.plan as 'stars' | 'coins', active: st.active, until: st.until, autoRenew: l.autoRenew,
        nextPayment: !st.active ? null : l.plan === 'coins' ? (l.autoRenew ? st.until : null) : st.until,
        group: l.groupId ? { id: l.groupId, title: title ?? 'Guruh' } : null,
      };
    });
}

export const getLicense = (id: number) => db.query.groupLicenses.findFirst({ where: eq(schema.groupLicenses.id, id) });

/**
 * To'lov uchun litsenziya: mavjudini (o'ziniki) yoki yangi qoralama.
 * groupId berilsa — shu guruhga (guruhda boshqa egasining faol litsenziyasi bo'lmasa).
 */
async function licenseFor(ownerId: number, opts: { licenseId?: number; groupId?: number }, plan: 'stars' | 'coins'): Promise<License> {
  if (opts.licenseId) {
    const l = await getLicense(opts.licenseId);
    if (!l || l.ownerId !== ownerId) return fail('Litsenziya topilmadi');
    if (l.groupId && (await isGroupBlocked(l.groupId))) fail(BLOCKED_TEXT);
    return l;
  }
  if (opts.groupId) {
    const g = await db.query.groups.findFirst({ where: eq(schema.groups.id, opts.groupId) });
    if (!g) fail("Guruh topilmadi — avval botni guruhga qo'shing");
    if (g!.isBlocked) fail(BLOCKED_TEXT);
    const cur = await db.query.groupLicenses.findFirst({ where: eq(schema.groupLicenses.groupId, opts.groupId) });
    if (cur) {
      if (cur.ownerId === ownerId) return cur;
      if (licenseState(cur).active) fail('Bu guruhda bot boshqa foydalanuvchi tomonidan allaqachon yoqilgan');
      // muddati o'tgan begona litsenziya guruhdan ajratiladi
      await db.update(schema.groupLicenses).set({ groupId: null }).where(eq(schema.groupLicenses.id, cur.id));
    }
    const [l] = await db.insert(schema.groupLicenses).values({ ownerId, groupId: opts.groupId, plan }).returning();
    return l!;
  }
  // guruhsiz: guruhga hali ulanmagan FAOL litsenziya bo'lsa — o'sha (qayta bosish ikkinchi litsenziya ochib, ikki marta yechmasin)
  const unbound = await db.select().from(schema.groupLicenses)
    .where(and(eq(schema.groupLicenses.ownerId, ownerId), isNull(schema.groupLicenses.groupId))).orderBy(desc(schema.groupLicenses.id));
  const activeUnbound = unbound.find((x) => licenseState(x).active);
  if (activeUnbound) return activeUnbound;
  // to'lanmagan qoralamani qayta ishlatamiz (ko'p bosilsa ko'p qator yaratilmasin)
  const draft = await db.query.groupLicenses.findFirst({
    where: and(eq(schema.groupLicenses.ownerId, ownerId), isNull(schema.groupLicenses.groupId), isNull(schema.groupLicenses.paidUntil), isNull(schema.groupLicenses.paidDay)),
  });
  if (draft) return draft;
  const [l] = await db.insert(schema.groupLicenses).values({ ownerId, plan }).returning();
  return l!;
}

/** Oylik Stars obunasi havolasi (har oy avtomatik yangilanadi) */
export async function createLicenseInvoiceLink(api: Api, ownerId: number, opts: { licenseId?: number; groupId?: number }) {
  const { monthlyStars } = await getSetting('groupAccess');
  const l = await licenseFor(ownerId, opts, 'stars');
  const st = licenseState(l);
  if (l.plan === 'coins' && st.active && l.autoRenew) fail("Bu litsenziya tanga bilan to'lanyapti. Avval kunlik yechishni to'xtating.");
  // faol Stars obunasi Telegram tomonidan har oy o'zi yangilanadi — ikkinchi obuna ochilsa ikki marta yechiladi
  if (l.plan === 'stars' && st.active) {
    fail(`Stars obunasi allaqachon faol (${fmtDate(st.until!)} gacha) va har oy avtomatik yangilanadi.${l.groupId ? '' : " Avval uni «Guruhga qo'shish» tugmasi bilan guruhingizga ulang."}`);
  }
  return api.createInvoiceLink(
    'Botni guruhingizda ishlatish', "Barcha o'yinlar guruhingizda 30 kun. Har oy avtomatik yangilanadi, istalgan vaqtda bekor qilasiz.",
    `${LICENSE_SKU}:${ownerId}:${l.id}`, '', 'XTR', [{ label: '30 kun', amount: monthlyStars }], { subscription_period: 2592000 },
  );
}

export async function validateLicensePurchase(ownerId: number, licenseId: number, amount: number): Promise<string | null> {
  const l = await getLicense(licenseId);
  if (!l || l.ownerId !== ownerId) return 'Litsenziya topilmadi';
  if (l.groupId && (await isGroupBlocked(l.groupId))) return BLOCKED_TEXT;
  const { monthlyStars } = await getSetting('groupAccess');
  return monthlyStars === amount ? null : "Narx o'zgargan, qaytadan urinib ko'ring";
}

/** Stars to'lovi (birinchi va har oylik yangilanish): +30 kun */
export async function fulfillLicensePurchase(licenseId: number) {
  const [l] = await db.update(schema.groupLicenses).set({
    plan: 'stars', autoRenew: true, paidDay: null,
    paidUntil: sql`greatest(coalesce(${schema.groupLicenses.paidUntil}, now()), now()) + interval '30 days'`,
  }).where(eq(schema.groupLicenses.id, licenseId)).returning();
  if (l?.groupId) invalidateGroupAccess(l.groupId);
  return l ?? null;
}

/** Kunlik tanga rejasini yoqish: bugungi kun darhol yechiladi, keyin har kuni 00:00 da */
export async function activateCoinsPlan(ownerId: number, opts: { licenseId?: number; groupId?: number }) {
  const { dailyCoins } = await getSetting('groupAccess');
  const l = await licenseFor(ownerId, opts, 'coins');
  if (l.plan === 'stars' && licenseState(l).active) fail("Bu litsenziya Stars bilan to'langan — muddati tugagach tangaga o'tishingiz mumkin");
  const day = dailyKey();
  if (l.plan === 'coins' && l.paidDay === day) {
    await db.update(schema.groupLicenses).set({ autoRenew: true }).where(eq(schema.groupLicenses.id, l.id));
  } else {
    try {
      await changeCoins({ userId: ownerId, amount: -dailyCoins, reason: 'group_license', refType: 'license', refId: String(l.id), idempotencyKey: `glic:${l.id}:${day}` });
    } catch (e) {
      if (e instanceof InsufficientCoinsError) fail(`Tanga yetarli emas: kuniga ${dailyCoins} tanga kerak`);
      throw e;
    }
    await db.update(schema.groupLicenses).set({ plan: 'coins', paidDay: day, paidUntil: null, autoRenew: true }).where(eq(schema.groupLicenses.id, l.id));
  }
  if (l.groupId) invalidateGroupAccess(l.groupId);
  return (await getLicense(l.id))!;
}

/** Tanga rejasi: har kuni yechishni to'xtatish/qayta yoqish (to'langan kun oxirigacha ishlayveradi) */
export async function setAutoRenew(ownerId: number, licenseId: number, on: boolean) {
  const [l] = await db.update(schema.groupLicenses).set({ autoRenew: on })
    .where(and(eq(schema.groupLicenses.id, licenseId), eq(schema.groupLicenses.ownerId, ownerId))).returning();
  return l ?? fail('Litsenziya topilmadi');
}

/**
 * Bot guruhga qo'shilganda: egasining guruhga ulanmagan faol litsenziyasi shu guruhga ulanadi.
 * licenseId berilsa — aynan o'sha (startgroup=lic_<id> havolasi).
 */
export async function bindLicense(ownerId: number, groupId: number, licenseId?: number): Promise<License | null> {
  const cur = await db.query.groupLicenses.findFirst({ where: eq(schema.groupLicenses.groupId, groupId) });
  if (cur && licenseState(cur).active) return cur.ownerId === ownerId ? cur : null;
  const candidates = await db.select().from(schema.groupLicenses).where(and(
    eq(schema.groupLicenses.ownerId, ownerId), isNull(schema.groupLicenses.groupId),
    licenseId ? eq(schema.groupLicenses.id, licenseId) : sql`true`,
  )).orderBy(desc(schema.groupLicenses.id));
  const l = candidates.find((x) => licenseState(x).active);
  if (!l) return null;
  if (cur) await db.update(schema.groupLicenses).set({ groupId: null }).where(eq(schema.groupLicenses.id, cur.id));
  const [b] = await db.update(schema.groupLicenses).set({ groupId }).where(eq(schema.groupLicenses.id, l.id)).returning();
  invalidateGroupAccess(groupId);
  return b ?? null;
}

/** Litsenziyani boshqa guruhga ko'chirish uchun hozirgi guruhdan ajratish */
export async function unbindLicense(ownerId: number, licenseId: number) {
  const l = await getLicense(licenseId);
  if (!l || l.ownerId !== ownerId) return fail('Litsenziya topilmadi');
  await db.update(schema.groupLicenses).set({ groupId: null }).where(eq(schema.groupLicenses.id, licenseId));
  if (l.groupId) invalidateGroupAccess(l.groupId);
}

/**
 * Har kuni 00:00 (Toshkent): tanga rejasidagi litsenziyalardan kunlik to'lov yechiladi.
 * Faqat kecha to'langanlar yangilanadi (uzoq to'lanmaganlar o'z-o'zidan yoqilmaydi). Idempotent.
 */
/** Kunlik yechish o'tkazib yuborilsa (server o'chiq bo'lgan kunlar) shu muddatgacha qayta tiklanadi */
const MISSED_DAYS = 3;
/** "to'xtatildi" xabari bir kunda bir marta (qayta urinishlarda takrorlanmasin) */
const stopNotified = new Set<string>();

export async function chargeDailyLicenses(api?: Api, now = new Date()) {
  const today = dailyKey(now);
  const yesterday = dailyKey(new Date(now.getTime() - 86400_000));
  const oldest = dailyKey(new Date(now.getTime() - MISSED_DAYS * 86400_000));
  const { dailyCoins } = await getSetting('groupAccess');
  // kecha (yoki server o'chiq bo'lgan so'nggi kunlarda) to'langan, bugun hali yechilmaganlar
  const due = await db.select({ l: schema.groupLicenses, title: schema.groups.title }).from(schema.groupLicenses)
    .leftJoin(schema.groups, eq(schema.groups.id, schema.groupLicenses.groupId))
    .where(and(eq(schema.groupLicenses.plan, 'coins'), sql`${schema.groups.isBlocked} is not true`, // bloklangan guruh uchun tanga yechilmaydi
      sql`${schema.groupLicenses.paidDay} >= ${oldest} and ${schema.groupLicenses.paidDay} < ${today}`));
  let charged = 0, stopped = 0, errors = 0;
  const notifyOnce = async (l: License, fn: () => Promise<unknown>) => {
    const k = `${l.id}:${today}`;
    if (stopNotified.has(k)) return;
    if (stopNotified.size > 50_000) stopNotified.clear();
    stopNotified.add(k);
    await fn();
  };
  for (const { l, title } of due) {
    const where = title ? `«${title}» guruhida` : 'guruhingizda';
    if (l.groupId) invalidateGroupAccess(l.groupId);
    if (!l.autoRenew) {
      // to'xtatilgan: xabar faqat to'xtagan kuni (kecha oxirgi to'langan kun bo'lsa)
      if (l.paidDay === yesterday) {
        stopped++;
        await notifyOnce(l, () => api?.sendMessage(l.ownerId, `⏹ ${where} bot to'xtatildi (kunlik to'lov o'chirilgan). Qayta yoqish: /guruhim`).catch(() => {}) ?? Promise.resolve());
      }
      continue;
    }
    try {
      await changeCoins({ userId: l.ownerId, amount: -dailyCoins, reason: 'group_license', refType: 'license', refId: String(l.id), idempotencyKey: `glic:${l.id}:${today}` });
      await db.update(schema.groupLicenses).set({ paidDay: today }).where(eq(schema.groupLicenses.id, l.id));
      charged++;
    } catch (e) {
      if (!(e instanceof InsufficientCoinsError)) { errors++; console.error('[license charge]', l.id, e); continue; }
      stopped++;
      // tanga yetmadi: avtomatik yechish o'chiriladi — egasi tanga yig'ib /guruhim orqali qayta yoqadi
      await db.update(schema.groupLicenses).set({ autoRenew: false }).where(eq(schema.groupLicenses.id, l.id));
      await notifyOnce(l, async () => {
        await api?.sendMessage(l.ownerId,
          `⚠️ Tanga yetmadi: ${where} botni ishlatish uchun kuniga ${dailyCoins} tanga kerak. Bot shu guruhda to'xtatildi.\nTanga yig'ing yoki Stars bilan to'lang: /guruhim`).catch(() => {});
        if (l.groupId) await api?.sendMessage(l.groupId, "🔒 Bot to'xtatildi: guruh egasining hisobida tanga tugadi. Egasi /guruhim orqali qayta yoqishi mumkin.").catch(() => {});
      });
    }
  }
  return { charged, stopped, errors };
}

/** Har daqiqada chaqiriladi: kun almashganda (va server ishga tushganda) bir marta yechadi */
let lastChargeDay = '';
export async function dailyLicenseTick(api?: Api) {
  const today = dailyKey();
  if (today === lastChargeDay) return;
  lastChargeDay = today;
  try {
    const r = await chargeDailyLicenses(api);
    if (r.charged || r.stopped || r.errors) console.log(`[license] ${today}: yechildi ${r.charged}, to'xtatildi ${r.stopped}, xato ${r.errors}`);
    // vaqtinchalik xato bo'lgan litsenziyalar keyingi tekshiruvda qayta urinib ko'riladi (yechish idempotent)
    if (r.errors) lastChargeDay = '';
  } catch (e) {
    lastChargeDay = ''; // keyingi daqiqada qayta urinadi
    throw e;
  }
}

/** Admin ro'yxati uchun: guruhlarga ulangan litsenziyalar */
export async function licensesByGroup(ids: number[]) {
  if (!ids.length) return new Map<number, License>();
  const rows = await db.select().from(schema.groupLicenses).where(inArray(schema.groupLicenses.groupId, ids));
  return new Map(rows.map((r) => [r.groupId!, r]));
}

export const fmtDate = (d: Date) => d.toLocaleDateString('uz', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric' });
export const fmtDateTime = (d: Date) => `${fmtDate(d)}, ${d.toLocaleTimeString('uz', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hour12: false })}`;
