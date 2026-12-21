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
}

export const DEFAULT_SETTINGS: SettingsMap = {
  subscription: { enabled: false, exemptTelegramPremium: false, exemptAppPremium: true, checkInGroups: false },
  economy: { dailyCoinCap: 500, referralRewardCoins: 100, premiumMonthlyStars: 150 },
};

const cache = new Map<string, { v: unknown; at: number }>();
const TTL = 30_000;

export async function getSetting<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K]> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL) return c.v as SettingsMap[K];
  const row = await db.query.appSettings.findFirst({ where: eq(schema.appSettings.key, key) });
  const v = { ...DEFAULT_SETTINGS[key], ...((row?.value as object) ?? {}) } as SettingsMap[K];
  cache.set(key, { v, at: Date.now() });
  return v;
}

export async function setSetting<K extends keyof SettingsMap>(key: K, patch: Partial<SettingsMap[K]>) {
  const next = { ...(await getSetting(key)), ...patch };
  await db.insert(schema.appSettings).values({ key, value: next })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value: next, updatedAt: new Date() } });
  cache.delete(key);
  return next;
}
