/**
 * Vazifalar: kunlik vazifalar (har kuni yangilanadi) va admin qo'shgan "kanalga obuna bo'ling" vazifalari (bir martalik).
 * Mukofot faqat server tekshirgandan keyin beriladi va ikki marta berilmaydi (idempotencyKey + claim jadvali).
 */
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Api } from 'grammy';
import { dailyKey } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { changeCoins } from './coins';

export class QuestError extends Error { statusCode = 400; }
const fail = (m: string): never => { throw new QuestError(m); };

const DAILY = [
  { id: 'play3', title: "3 ta o'yin o'ynang", goal: 3, reward: 30 },
  { id: 'daily_word', title: "Kunlik so'zni toping", goal: 1, reward: 20 },
] as const;

export interface QuestView {
  id: string; kind: 'daily' | 'channel'; title: string; progress: number; goal: number; reward: number; claimed: boolean; url?: string;
}

async function dailyRow(userId: number, day = dailyKey()) {
  return db.query.dailyProgress.findFirst({ where: and(eq(schema.dailyProgress.userId, userId), eq(schema.dailyProgress.day, day)) });
}

const progressOf = (id: string, dp: Awaited<ReturnType<typeof dailyRow>>) =>
  id === 'play3' ? Math.min(dp?.gamesPlayed ?? 0, 3) : dp?.wordSolved ? 1 : 0;

export async function listQuests(userId: number): Promise<QuestView[]> {
  const dp = await dailyRow(userId);
  const claimed = new Set(dp?.questsClaimed ?? []);
  const daily: QuestView[] = DAILY.map((q) => ({ id: q.id, kind: 'daily', title: q.title, progress: progressOf(q.id, dp), goal: q.goal, reward: q.reward, claimed: claimed.has(q.id) }));
  const tasks = await db.select().from(schema.channelTasks).where(eq(schema.channelTasks.isActive, true)).orderBy(asc(schema.channelTasks.id));
  const done = tasks.length
    ? new Set((await db.select({ id: schema.channelTaskClaims.taskId }).from(schema.channelTaskClaims).where(eq(schema.channelTaskClaims.userId, userId))).map((r) => r.id))
    : new Set<number>();
  const channel: QuestView[] = tasks.map((t) => ({
    id: `ch_${t.id}`, kind: 'channel', title: t.title, progress: done.has(t.id) ? 1 : 0, goal: 1, reward: t.rewardCoins, claimed: done.has(t.id), url: t.url,
  }));
  return [...daily, ...channel];
}

/** Kunlik vazifa mukofotini olish: bajarilgan bo'lsa va bugun olinmagan bo'lsa */
async function claimDaily(userId: number, id: string) {
  const q = DAILY.find((x) => x.id === id) ?? fail('Vazifa topilmadi');
  const day = dailyKey();
  const dp = await dailyRow(userId, day);
  if (progressOf(q.id, dp) < q.goal) fail("Vazifa hali bajarilmagan");
  // atomik belgilash: parallel ikki so'rovdan faqat bittasi o'tadi
  const [row] = await db.update(schema.dailyProgress)
    .set({ questsClaimed: sql`${schema.dailyProgress.questsClaimed} || ${JSON.stringify([q.id])}::jsonb` })
    .where(and(eq(schema.dailyProgress.userId, userId), eq(schema.dailyProgress.day, day), sql`not (${schema.dailyProgress.questsClaimed} @> ${JSON.stringify([q.id])}::jsonb)`))
    .returning();
  if (!row) fail('Mukofot allaqachon olingan');
  return changeCoins({ userId, amount: q.reward, reason: 'quest', refType: 'quest', refId: `${day}:${q.id}`, idempotencyKey: `quest:${day}:${q.id}:${userId}` });
}

const MEMBER = new Set(['creator', 'administrator', 'member']);

/** Kanal vazifasi: bot kanalda a'zolikni tekshiradi, keyin bir martalik mukofot */
async function claimChannel(api: Api, userId: number, taskId: number) {
  const t = await db.query.channelTasks.findFirst({ where: and(eq(schema.channelTasks.id, taskId), eq(schema.channelTasks.isActive, true)) });
  if (!t) return fail('Vazifa topilmadi');
  let ok = false;
  try {
    const m = await api.getChatMember(t.chatId, userId);
    ok = MEMBER.has(m.status) || (m.status === 'restricted' && m.is_member);
  } catch {
    fail("Obunani hozir tekshirib bo'lmadi. Keyinroq urinib ko'ring.");
  }
  if (!ok) fail("Avval kanalga obuna bo'ling, keyin «Tekshirish» ni bosing");
  const ins = await db.insert(schema.channelTaskClaims).values({ taskId, userId }).onConflictDoNothing().returning();
  if (!ins.length) fail('Mukofot allaqachon olingan');
  return changeCoins({ userId, amount: t.rewardCoins, reason: 'channel_task', refType: 'task', refId: String(taskId), idempotencyKey: `task:${taskId}:${userId}` });
}

export async function claimQuest(api: Api, userId: number, id: string) {
  const m = /^ch_(\d+)$/.exec(id);
  return m ? claimChannel(api, userId, Number(m[1])) : claimDaily(userId, id);
}

// ───────── Admin ─────────
export const listChannelTasks = () => db.select().from(schema.channelTasks).orderBy(asc(schema.channelTasks.id));

export async function addChannelTask(input: { chatId: number; title: string; url: string; rewardCoins: number }) {
  const [row] = await db.insert(schema.channelTasks).values(input).returning();
  return row!;
}

export async function updateChannelTask(id: number, patch: { rewardCoins?: number; isActive?: boolean; title?: string }) {
  const [row] = await db.update(schema.channelTasks).set(patch).where(eq(schema.channelTasks.id, id)).returning();
  return row ?? fail('Vazifa topilmadi');
}

export async function deleteChannelTask(id: number) {
  // olingan mukofotlar tarixi coin_transactions'da qoladi
  await db.delete(schema.channelTasks).where(eq(schema.channelTasks.id, id));
}
