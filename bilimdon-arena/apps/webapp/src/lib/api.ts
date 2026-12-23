import { initData } from './telegram';
import { demoApi } from './demo';

const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
/** Lokal ishlab chiqish: backend ALLOW_DEV_AUTH=true bo'lsa VITE_DEV_AUTH=dev:1:Ali */
const DEV_AUTH_ENV = (import.meta.env.VITE_DEV_AUTH as string | undefined) ?? '';
// dev build'da bir nechta o'yinchini sinash: localStorage['bilimdon-dev-auth'] = 'dev:2:Vali'
const DEV_AUTH = DEV_AUTH_ENV ? (localStorage.getItem('bilimdon-dev-auth') || DEV_AUTH_ENV) : '';
const auth = initData || DEV_AUTH;

/** Backend manzili yo'q yoki Telegram tashqarisida bo'lsa — demo rejim (lokal ma'lumotlar). */
export const isDemo = !API || !auth;

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  if (isDemo) return demoApi<T>(path, opts);
  const res = await fetch(API + path, {
    method: opts.method ?? 'GET',
    headers: { Authorization: `tma ${auth}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  }).catch(() => { throw new ApiError("Serverga ulanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.", 0); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? 'Tarmoq xatosi', res.status);
  return data as T;
}

export const wsUrl = () => {
  const rawBase =
    (import.meta.env.VITE_WS_URL as string | undefined)?.trim() ||
    API.replace(/^http(s?):\/\//i, (_, s) => (s ? 'wss://' : 'ws://'));

  const normalized = rawBase
    .replace(/\/+$/, '')
    .replace(/\/ws$/i, '');

  const sep = normalized.includes('?') ? '&' : '?';
  return `${normalized}/ws${sep}initData=${encodeURIComponent(auth)}`;
};

// ───────── Javob turlari ─────────
export interface Me {
  user: {
    id: number; firstName: string; username: string | null; photoUrl: string | null; coins: number; xp: number; level: number;
    streakDays: number; ratingChess: number; ratingXo: number; frame: string | null; badge?: string | null; skins?: Record<string, string>; isPremium: boolean; favoriteGames: string[]; isAdmin?: boolean;
  };
  subscription: { ok: boolean; missing: { chatId: number; title: string; url: string | null }[] };
  startParam: { kind: string; sessionId?: string };
  referralLink: string;
  onlineNow: number;
}
export interface LbRow { rank: number; id: number; name: string; score: number; frame?: string | null; badge?: string | null }
export interface DailyWord { day: string; maxTries: number; solved: boolean; hints?: { pos: number; letter: string }[]; hintsLeft?: number; hintItems?: number; rows: { guess: string; marks: ('correct' | 'present' | 'absent')[] }[]; answer: string | null }
export interface Quest { id: string; kind?: 'daily' | 'channel'; title: string; progress: number; goal: number; reward: number; claimed?: boolean; url?: string }
export interface License { id: number; plan: 'stars' | 'coins'; active: boolean; until: string | null; autoRenew: boolean; nextPayment: string | null; group: { id: number; title: string } | null; addUrl: string | null }
export interface LicensesInfo { enabled: boolean; monthlyStars: number; dailyCoins: number; trialDays: number; coins: number; addUrl: string; licenses: License[] }
export interface HistoryInfo {
  balance: number; earned: number; spent: number; starsSpent: number; hasMore: boolean;
  coins: { id: number; amount: number; balanceAfter: number; reason: string; refType: string | null; refId: string | null; at: string }[];
  stars: { id: number; stars: number; product: string; status: string; recurring: boolean; at: string }[];
}
export interface ShopItem { id: string; category: string; gameSlug: string | null; title: string; description?: string | null; priceCoins: number | null; priceStars: number | null; allowedInTournaments: boolean }
export interface StarsProduct { sku: string; title: string; description: string; stars: number; recurring?: boolean; giftable?: boolean }
