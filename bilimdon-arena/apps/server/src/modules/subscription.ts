import { asc, eq } from 'drizzle-orm';
import type { Api } from 'grammy';
import { db, schema } from '../db/client';
import { getSetting } from './settings';
import { getUser, hasAppPremium } from './users';

/** UX buzilmasligi uchun majburiy kanallar soni 2 tadan oshmaydi. */
export const MAX_MANDATORY_CHANNELS = 2;

export interface ChannelInfo { chatId: number; title: string; url: string | null }
export interface SubscriptionResult { ok: boolean; exempt?: 'tg_premium' | 'app_premium' | 'disabled'; missing: ChannelInfo[] }

const MEMBER_STATUSES = new Set(['creator', 'administrator', 'member']);
// ijobiy natija 5 daqiqa, salbiy 20 soniya keshlanadi (getChatMember limitlariga tushmaslik uchun)
const cache = new Map<string, { ok: boolean; at: number }>();
const POS_TTL = 5 * 60_000;
const NEG_TTL = 20_000;

export async function activeChannels() {
  return db.select().from(schema.mandatoryChannels)
    .where(eq(schema.mandatoryChannels.isActive, true))
    .orderBy(asc(schema.mandatoryChannels.sort))
    .limit(MAX_MANDATORY_CHANNELS);
}

async function isMember(api: Api, chatId: number, userId: number, force: boolean): Promise<boolean> {
  const key = `${chatId}:${userId}`;
  const c = cache.get(key);
  if (!force && c && Date.now() - c.at < (c.ok ? POS_TTL : NEG_TTL)) return c.ok;
  let ok = false;
  try {
    const m = await api.getChatMember(chatId, userId);
    ok = MEMBER_STATUSES.has(m.status) || (m.status === 'restricted' && m.is_member);
  } catch (e) {
    // Bot kanalda admin bo'lmasa getChatMember xato beradi — foydalanuvchini bloklamaymiz, adminni ogohlantiramiz.
    console.warn(`[subscription] getChatMember(${chatId}) xato — bot kanalga admin qilinganini tekshiring`, (e as Error).message);
    ok = true;
  }
  cache.set(key, { ok, at: Date.now() });
  return ok;
}

/**
 * Server tomonda majburiy obunani tekshiradi.
 * force=true — "Obunani tekshirish" tugmasi bosilganda keshni chetlab o'tadi.
 */
export async function checkSubscription(api: Api, userId: number, opts: { force?: boolean; isTgPremium?: boolean } = {}): Promise<SubscriptionResult> {
  const cfg = await getSetting('subscription');
  if (!cfg.enabled) return { ok: true, exempt: 'disabled', missing: [] };
  if (cfg.exemptTelegramPremium && opts.isTgPremium) return { ok: true, exempt: 'tg_premium', missing: [] };
  if (cfg.exemptAppPremium) {
    const u = await getUser(userId);
    if (u && hasAppPremium(u)) return { ok: true, exempt: 'app_premium', missing: [] };
  }
  const channels = await activeChannels();
  const missing: ChannelInfo[] = [];
  for (const ch of channels) {
    if (!(await isMember(api, ch.chatId, userId, !!opts.force))) {
      missing.push({ chatId: ch.chatId, title: ch.title, url: ch.inviteLink ?? (ch.username ? `https://t.me/${ch.username.replace(/^@/, '')}` : null) });
    }
  }
  return { ok: missing.length === 0, missing };
}

export async function addChannel(input: { chatId: number; title: string; username?: string; inviteLink?: string }) {
  const count = (await activeChannels()).length;
  if (count >= MAX_MANDATORY_CHANNELS) throw new Error(`Ko'pi bilan ${MAX_MANDATORY_CHANNELS} ta faol kanal bo'lishi mumkin`);
  const [row] = await db.insert(schema.mandatoryChannels).values({ ...input, sort: count })
    .onConflictDoUpdate({ target: schema.mandatoryChannels.chatId, set: { ...input, isActive: true } }).returning();
  return row;
}

export async function setChannelActive(id: number, isActive: boolean) {
  if (isActive && (await activeChannels()).length >= MAX_MANDATORY_CHANNELS) throw new Error('Faol kanallar limiti to\'lgan');
  await db.update(schema.mandatoryChannels).set({ isActive }).where(eq(schema.mandatoryChannels.id, id));
}

export async function removeChannel(id: number) {
  await db.delete(schema.mandatoryChannels).where(eq(schema.mandatoryChannels.id, id));
}
