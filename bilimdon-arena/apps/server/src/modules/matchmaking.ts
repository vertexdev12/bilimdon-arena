import { createSession } from './sessions';
import { REALTIME_GAMES } from '../realtime/games';

/**
 * Tasodifiy raqib qidirish (bitta server nusxasi, xotirada — xonalar ham shunday).
 * Mijoz har ~2 soniyada so'raydi; so'rovsiz qolgan navbat yozuvi (ilova yopildi) o'zi o'chadi.
 * Topilganda: navbatda kutgan o'yinchi sessiya egasi (1-o'rin), yangi kelgan — raqib.
 */
const STALE_MS = 8_000;
const MATCH_TTL_MS = 60_000;

interface Waiting { userId: number; name: string; at: number; seen: number }
const queues = new Map<string, Waiting[]>();
/** topilgan juftlik: kutgan o'yinchi keyingi so'rovda sessiya id sini oladi */
const matched = new Map<number, { sessionId: string; gameSlug: string; opponent: string; at: number }>();

const fresh = (q: Waiting[], now: number) => q.filter((w) => now - w.seen < STALE_MS);

export type MatchResult =
  | { status: 'waiting'; waitedSec: number; searching: number }
  | { status: 'matched'; sessionId: string; gameSlug: string; opponent: string };

export async function findMatch(user: { id: number; name: string }, gameSlug: string, now = Date.now()): Promise<MatchResult> {
  if (!REALTIME_GAMES[gameSlug]) throw new Error("Bu o'yinda tasodifiy raqib yo'q");
  for (const [uid, m] of matched) if (now - m.at > MATCH_TTL_MS) matched.delete(uid);

  // avval topilgan juftlik bo'lsa — darhol qaytaramiz
  const mine = matched.get(user.id);
  if (mine && mine.gameSlug === gameSlug) {
    matched.delete(user.id);
    return { status: 'matched', sessionId: mine.sessionId, gameSlug, opponent: mine.opponent };
  }

  // boshqa o'yinlar navbatidan chiqaramiz (bir vaqtda bitta qidiruv)
  for (const [slug, q] of queues) if (slug !== gameSlug) queues.set(slug, q.filter((w) => w.userId !== user.id));

  const q = fresh(queues.get(gameSlug) ?? [], now);
  const me = q.find((w) => w.userId === user.id);
  const other = q.find((w) => w.userId !== user.id);
  if (other) {
    // juftlik: navbatdan ikkalasini olib tashlab, sessiyani darhol yaratamiz (ikki parallel so'rov bitta raqibni olmasin)
    queues.set(gameSlug, q.filter((w) => w.userId !== other.userId && w.userId !== user.id));
    try {
      const sessionId = await createSession({ gameSlug, creatorId: other.userId });
      matched.set(other.userId, { sessionId, gameSlug, opponent: user.name, at: now });
      return { status: 'matched', sessionId, gameSlug, opponent: other.name };
    } catch (e) {
      // sessiya ochilmadi — kutgan o'yinchini navbatga qaytaramiz
      queues.set(gameSlug, [other, ...(queues.get(gameSlug) ?? [])]);
      throw e;
    }
  }
  if (me) me.seen = now;
  else q.push({ userId: user.id, name: user.name, at: now, seen: now });
  queues.set(gameSlug, q);
  const w = q.find((x) => x.userId === user.id)!;
  return { status: 'waiting', waitedSec: Math.round((now - w.at) / 1000), searching: q.length };
}

export function cancelMatch(userId: number) {
  for (const [slug, q] of queues) queues.set(slug, q.filter((w) => w.userId !== userId));
  matched.delete(userId);
}

/** O'yinlar ro'yxati uchun: hozir qaysi o'yinda nechta odam raqib qidiryapti */
export function searchingCounts(now = Date.now()) {
  const out: Record<string, number> = {};
  for (const [slug, q] of queues) { const n = fresh(q, now).length; if (n) out[slug] = n; }
  return out;
}
