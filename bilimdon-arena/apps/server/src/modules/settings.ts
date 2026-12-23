import { eq } from 'drizzle-orm';
import { db, schema } from '../db/client';

/** Admin paneldan boshqariladigan sozlamalar va ularning standart qiymatlari. */
export interface SettingsMap {
  subscription: {
    enabled: boolean;
    /** Telegram Premium foydalanuvchilarini istisno qilish */
    exemptTelegramPremium: boolean;
    /** Ilova Premium obunachilarini istisno qilish */
    exemptAppPremium: boolean;
    /** qayerda tekshiriladi */
    checkInGroups: boolean;
  };
  economy: {
    dailyCoinCap: number;
    referralRewardCoins: number;
    premiumMonthlyStars: number;
  };
  /** Guruh obunasi: botni guruhda ishlatish pullik (oylik Stars) */
  groupAccess: {
    enabled: boolean;
    monthlyStars: number;
    /** botni guruhda ishlatish: kunlik tanga narxi (har kuni 00:00 da yechiladi) */
    dailyCoins: number;
    /** yangi guruhga bepul sinov kunlari */
    trialDays: number;
    /** pullik rejim oxirgi marta yoqilgan vaqt (ISO) — eski guruhlar sinovi shundan hisoblanadi */
    enabledAt?: string | null;
  };
  /** Guruh o'yinlarining vaqtlari (soniyada) — admin paneldan o'zgartiriladi */
  timing: {
    /** o'yin slug → bitta savolga javob berish vaqti */
    answerSec: Record<string, number>;
    /** savollar orasidagi tanaffus (to'g'ri javob ko'rsatiladi) */
    pauseSec: number;
    /** viktorina mavzusiga ovoz berish vaqti */
    voteSec: number;
    /** So'z top: boshlovchi so'zni tushuntirishi uchun vaqt */
    soztopSec: number;
    /** So'z zanjiri: navbatdagi o'yinchining javob vaqti */
    zanjirTurnSec: number;
    /** So'z zanjiri: o'yinga qo'shilish vaqti */
    zanjirJoinSec: number;
  };
}

export const TIMED_GAMES = ['quiz', 'bayroq', 'matematika', 'soz', 'maqol', 'emoji', 'ugc'] as const;

export const DEFAULT_SETTINGS: SettingsMap = {
  subscription: { enabled: false, exemptTelegramPremium: false, exemptAppPremium: true, checkInGroups: false },
  economy: { dailyCoinCap: 500, referralRewardCoins: 100, premiumMonthlyStars: 150 },
  groupAccess: { enabled: false, monthlyStars: 100, dailyCoins: 100, trialDays: 3 },
  timing: { answerSec: Object.fromEntries(TIMED_GAMES.map((g) => [g, 3])), pauseSec: 3, voteSec: 12, soztopSec: 120, zanjirTurnSec: 20, zanjirJoinSec: 40 },
};

const cache = new Map<string, { v: unknown; at: number }>();
const TTL = 30_000;

export async function getSetting<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K]> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL) return c.v as SettingsMap[K];
  const row = await db.query.appSettings.findFirst({ where: eq(schema.appSettings.key, key) });
  const stored = (row?.value as Record<string, unknown>) ?? {};
  const v = { ...DEFAULT_SETTINGS[key], ...stored } as SettingsMap[K];
  // timing.answerSec — yangi qo'shilgan o'yinlar standart qiymatni olsin
  if (key === 'timing') (v as SettingsMap['timing']).answerSec = { ...DEFAULT_SETTINGS.timing.answerSec, ...(stored.answerSec as object ?? {}) };
  cache.set(key, { v, at: Date.now() });
  return v;
}

export async function setSetting<K extends keyof SettingsMap>(key: K, patch: Partial<SettingsMap[K]>) {
  const prev = await getSetting(key);
  const next = { ...prev, ...patch };
  // guruh obunasi yoqilganda: eski guruhlar darhol bloklanmasin — sinov muddati shu paytdan boshlanadi
  if (key === 'groupAccess') {
    const was = prev as SettingsMap['groupAccess'];
    const now = next as SettingsMap['groupAccess'];
    if (now.enabled && !was.enabled) now.enabledAt = new Date().toISOString();
  }
  await db.insert(schema.appSettings).values({ key, value: next })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value: next, updatedAt: new Date() } });
  cache.delete(key);
  return next;
}
