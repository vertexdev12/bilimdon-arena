/** Demo rejim: backend'siz Vercel preview'da UI va o'yinlarni ko'rsatish uchun. Ma'lumotlar haqiqiy emas. */
import { splitUzLetters, DAILY_WORDS, dailyKey, dailyWordIndex, isValidGuessShape, normalizeUz, scoreGuess, GAMES, boltaReplay, type BoltaTap } from '@bilimdon/shared';

const KEY = `bilimdon-demo-${dailyKey()}`;
interface DemoState { guesses: string[]; coins: number; favs: string[]; owned: string[]; hints: number[]; frame: string | null; badge: string | null; skins: Record<string, string>; claimed: string[]; lic: boolean; log: { amount: number; reason: string; at: string }[] }
const load = (): DemoState => ({
  guesses: [], coins: 1750, favs: ['quiz', 'shaxmat'], owned: ['frame_gold', 'badge_brain', 'hint_daily'], hints: [], frame: 'frame_gold', badge: 'badge_brain', skins: {}, claimed: [], lic: false, log: [],
  ...(JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}),
});
/** Do'kon (server seed bilan bir xil) */
const SHOP: { id: string; category: string; gameSlug: string | null; title: string; description?: string; priceCoins: number }[] = [
  { id: 'frame_silver', category: 'frame', gameSlug: null, title: 'Kumush ramka', priceCoins: 300 },
  { id: 'frame_gold', category: 'frame', gameSlug: null, title: 'Oltin ramka', priceCoins: 800 },
  { id: 'frame_neon', category: 'frame', gameSlug: null, title: 'Neon ramka', priceCoins: 1200 },
  { id: 'frame_aqua', category: 'frame', gameSlug: null, title: 'Aquamarin ramka', priceCoins: 1500 },
  { id: 'frame_fire', category: 'frame', gameSlug: null, title: 'Olov ramka', priceCoins: 2000 },
  { id: 'frame_rainbow', category: 'frame', gameSlug: null, title: 'Kamalak ramka', priceCoins: 3000 },
  { id: 'badge_star', category: 'badge', gameSlug: null, title: 'Yulduz nishoni ⭐', priceCoins: 400 },
  { id: 'badge_brain', category: 'badge', gameSlug: null, title: 'Bilimdon nishoni 🧠', priceCoins: 600 },
  { id: 'badge_fire', category: 'badge', gameSlug: null, title: 'Olov nishoni 🔥', priceCoins: 900 },
  { id: 'badge_crown', category: 'badge', gameSlug: null, title: 'Toj nishoni 👑', priceCoins: 1500 },
  { id: 'badge_diamond', category: 'badge', gameSlug: null, title: 'Olmos nishoni 💎', priceCoins: 2500 },
  { id: 'skin_chess_marble', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Marmar taxta', priceCoins: 700 },
  { id: 'skin_chess_neon', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Neon taxta', priceCoins: 900 },
  { id: 'skin_draughts_wood', category: 'skin', gameSlug: 'shashka', title: "Shashka: Yog'och taxta", priceCoins: 600 },
  { id: 'skin_billiard_red', category: 'skin', gameSlug: 'billiard', title: 'Billiard: Qizil movut', priceCoins: 600 },
  { id: 'skin_billiard_blue', category: 'skin', gameSlug: 'billiard', title: "Billiard: Ko'k movut", priceCoins: 600 },
  { id: 'boost_streak', category: 'boost', gameSlug: null, title: 'Seriya himoyasi', description: "Bir kun o'ynamasangiz ham kunlik seriya uzilmaydi (o'zi ishlatiladi)", priceCoins: 150 },
  { id: 'hint_daily', category: 'boost', gameSlug: 'soz', title: "Kunlik so'z: harf ochish", description: "Bugungi so'zdan bitta harfni ochadi (kuniga 2 ta)", priceCoins: 40 },
];
const save = (s: DemoState) => localStorage.setItem(KEY, JSON.stringify(s));

const demoRuns = new Map<string, number>();
const demoTournaments = () => {
  const h = 3600_000, now = Date.now();
  return [
    { id: 1, title: 'Bayroq kubogi', gameSlug: 'bayroq', gameTitle: 'Bayroq', emoji: '🚩', startsAt: new Date(now - 2 * h).toISOString(), endsAt: new Date(now + 20 * h).toISOString(),
      phase: 'running' as const, entryFeeStars: 25, prizes: [{ place: 1, coins: 2000, premiumDays: 30, stars: 500 }, { place: 2, coins: 1000, stars: 200 }, { place: 3, coins: 500 }],
      sponsorName: null, mode: 'single' as const, players: 48, maxAttempts: 5, me: { joined: true, played: true, score: 7, place: null, attempts: 1, allowedAttempts: 1 } },
    { id: 2, title: 'Bolta haftaligi', gameSlug: 'bolta', gameTitle: 'Bolta', emoji: '🪓', startsAt: new Date(now + 5 * h).toISOString(), endsAt: new Date(now + 7 * 24 * h).toISOString(),
      phase: 'upcoming' as const, entryFeeStars: 0, prizes: [{ place: 1, coins: 1000, premiumDays: 7 }], sponsorName: 'Kitob uyi', mode: 'best' as const, players: 12,
      maxAttempts: 5, me: { joined: true, played: false, score: 0, place: null, attempts: 0, allowedAttempts: 0 } },
  ];
};
const people = ['Dilnoza', 'Jasur', 'Malika', 'Sardor', 'Nodira', 'Bekzod', 'Shahzoda', 'Otabek', 'Gulnora', 'Aziz'];
const groups = ['Fizmat 11-B', 'Samarqand bilimdonlari', 'IT Park rezidentlari', 'Navoiy kitobxonlari', 'Toshkent shaxmatchilari', 'Andijon olimpiadachilari'];

function quests(s: DemoState) {
  const solved = daily(s.guesses, s).solved;
  return [
    { id: 'play3', kind: 'daily' as const, title: "3 ta o'yin o'ynang", progress: 3, goal: 3, reward: 30 },
    { id: 'daily_word', kind: 'daily' as const, title: "Kunlik so'zni toping", progress: solved ? 1 : 0, goal: 1, reward: 20 },
    { id: 'ch_1', kind: 'channel' as const, title: "«Bilimdon yangiliklari» kanaliga obuna bo'ling", progress: 0, goal: 1, reward: 50, url: 'https://t.me/bilimdon_news' },
  ].map((q) => ({ ...q, claimed: s.claimed.includes(q.id), progress: s.claimed.includes(q.id) ? q.goal : q.progress }));
}
function lic(s: DemoState) {
  const add = 'https://t.me/BilimdonArenaBot?startgroup=lic_1&admin=delete_messages+pin_messages+invite_users';
  const midnight = new Date(Date.parse(`${dailyKey()}T00:00:00+05:00`) + 86400_000).toISOString();
  return {
    enabled: true, monthlyStars: 100, dailyCoins: 100, trialDays: 3, addUrl: add.replace('lic_1', 'play'),
    licenses: [
      { id: 2, plan: 'stars', active: true, until: new Date(Date.now() + 21 * 86400_000).toISOString(), autoRenew: true, nextPayment: new Date(Date.now() + 21 * 86400_000).toISOString(), group: { id: -1002, title: 'Fizmat 11-B' }, addUrl: null },
      ...(s.lic ? [{ id: 1, plan: 'coins', active: true, until: midnight, autoRenew: true, nextPayment: midnight, group: null, addUrl: add }] : []),
    ],
  };
}

function daily(guesses: string[], s: DemoState) {
  const answer = DAILY_WORDS[dailyWordIndex()]!;
  const solved = guesses.some((g) => normalizeUz(g) === answer);
  const done = solved || guesses.length >= 6;
  const letters = splitUzLetters(answer);
  return {
    day: dailyKey(), maxTries: 6, solved, rows: guesses.map((g) => ({ guess: g, marks: scoreGuess(answer, g) })), answer: done ? answer : null,
    hints: s.hints.map((pos) => ({ pos, letter: letters[pos]! })), hintsLeft: done ? 0 : 2 - s.hints.length, hintItems: s.owned.filter((x) => x === 'hint_daily').length,
  };
}

export async function demoApi<T>(path: string, opts: { method?: string; body?: unknown }): Promise<T> {
  await new Promise((r) => setTimeout(r, 120));
  const s = load();
  const p = path.split('?')[0];
  const out = ((): unknown => {
    switch (p) {
      case '/api/me':
        return {
          user: { id: 1, firstName: 'Mehmon', username: null, photoUrl: null, coins: s.coins, xp: 1340, level: 4, streakDays: 3, ratingChess: 1284, ratingXo: 1190, frame: s.frame, badge: s.badge, skins: s.skins, isPremium: false, favoriteGames: s.favs, isAdmin: true },
          subscription: { ok: true, missing: [] }, startParam: { kind: 'none' }, referralLink: 'https://t.me/BilimdonArenaBot/play?startapp=r_1', onlineNow: 128,
        };
      case '/api/games': return GAMES;
      case '/api/leaderboard': {
        const league = path.includes('group_league');
        return { period: '2026-W51', rows: (league ? groups : people).map((name, i) => ({ rank: i + 1, id: i + 2, name, score: Math.round(4800 / (i + 1.3)) })) };
      }
      case '/api/sessions/live':
        return { online: 128, sessions: [
          { id: 'demo1', gameSlug: 'shaxmat', status: 'active', chatId: -1 }, { id: 'demo2', gameSlug: 'xo', status: 'waiting', chatId: -2 },
        ] };
      case '/api/quests': return { streakDays: 3, quests: quests(s) };
      case '/api/quests/claim': {
        const q = quests(s).find((x) => x.id === (opts.body as { id: string }).id);
        if (!q) throw new Error('Vazifa topilmadi');
        if (q.claimed) throw new Error('Mukofot allaqachon olingan');
        if (q.kind === 'daily' && q.progress < q.goal) throw new Error('Vazifa hali bajarilmagan');
        s.claimed.push(q.id); s.coins += q.reward; s.log.unshift({ amount: q.reward, reason: q.kind === 'channel' ? 'channel_task' : 'quest', at: new Date().toISOString() }); save(s);
        return { coins: s.coins, quests: quests(s) };
      }
      case '/api/licenses': return { coins: s.coins, ...lic(s) };
      case '/api/licenses/coins': {
        if (s.coins < 100) throw new Error('Tanga yetarli emas: kuniga 100 tanga kerak');
        if (!s.lic) { s.coins -= 100; s.lic = true; s.log.unshift({ amount: -100, reason: 'group_license', at: new Date().toISOString() }); save(s); }
        return { coins: s.coins, ...lic(s) };
      }
      case '/api/licenses/stars': throw new Error("Stars to'lovi faqat Telegram ichida ishlaydi");
      case '/api/history': {
        const base = [
          { amount: 30, reason: 'game_reward', h: 2 }, { amount: -800, reason: 'purchase', h: 20 }, { amount: 500, reason: 'stars_topup', h: 26 },
          { amount: 100, reason: 'referral', h: 50 }, { amount: 1000, reason: 'tournament_prize', h: 90 },
        ].map((x) => ({ amount: x.amount, reason: x.reason, at: new Date(Date.now() - x.h * 3600_000).toISOString() }));
        let bal = s.coins;
        const coins = [...s.log, ...base].map((c, i) => { const row = { id: 1000 - i, ...c, balanceAfter: bal, refType: null, refId: null }; bal -= c.amount; return row; });
        return { balance: s.coins, earned: coins.filter((c) => c.amount > 0).reduce((a, c) => a + c.amount, 0), spent: -coins.filter((c) => c.amount < 0).reduce((a, c) => a + c.amount, 0), starsSpent: 175, hasMore: false, coins,
          stars: [{ id: 2, stars: 25, product: 'tour_1', status: 'paid', recurring: false, at: new Date(Date.now() - 5 * 3600_000).toISOString() },
            { id: 1, stars: 150, product: 'coins_1200', status: 'paid', recurring: false, at: new Date(Date.now() - 26 * 3600_000).toISOString() }] };
      }
      case '/api/admin/tasks':
        return { tasks: [{ id: 1, title: "«Bilimdon yangiliklari» kanaliga obuna bo'ling", url: 'https://t.me/bilimdon_news', rewardCoins: 50, isActive: true, claims: 1284 }] };
      case '/api/admin/star-prizes':
        return { prizes: [
          { id: 2, userId: 300, name: 'Dilnoza', username: 'dilnoza', tournament: 'Bayroq kubogi', place: 1, stars: 500, status: 'pending', paidAt: null },
          { id: 1, userId: 301, name: 'Jasur', username: null, tournament: 'Viktorina haftaligi', place: 2, stars: 200, status: 'paid', paidAt: new Date(Date.now() - 86400_000).toISOString() },
        ] };
      case '/api/daily/word': return daily(s.guesses, s);
      case '/api/daily/word/guess': {
        const g = normalizeUz((opts.body as { guess: string }).guess);
        if (!isValidGuessShape(g)) throw new Error("5 ta harfli so'z kiriting");
        s.guesses.push(g); save(s);
        return daily(s.guesses, s);
      }
      case '/api/referrals':
        return { link: 'https://t.me/BilimdonArenaBot/play?startapp=r_1', invited: 4, qualified: 2, pending: [{ games: 1, seconds: 95 }, { games: 2, seconds: 150 }],
          milestones: [{ friends: 3, title: "3 do'st: Sandiq + emoji" }, { friends: 5, title: "5 do'st: 3 kun Premium" }] };
      case '/api/shop':
        return { coins: s.coins, owned: [...new Set(s.owned)].map((itemId) => ({ itemId, quantity: s.owned.filter((x) => x === itemId).length })), items: SHOP.map((x) => ({ ...x, priceStars: null, allowedInTournaments: true })), starsProducts: [
          { sku: 'coins_500', title: '500 tanga', description: '', stars: 50 },
          { sku: 'coins_1200', title: '1200 tanga (+20%)', description: '', stars: 100 },
          { sku: 'coins_3000', title: '3000 tanga (+50%)', description: '', stars: 200 },
          { sku: 'premium_month', title: 'Bilimdon Premium (1 oy)', description: 'Batafsil statistika, cheksiz shaxsiy testlar, VIP belgi', stars: 150, recurring: true },
          { sku: 'premium_gift_month', title: "Premium sovg'a (1 oy)", description: "Do'stingizga 30 kunlik Premium", stars: 150, giftable: true },
        ] };
      case '/api/shop/buy': {
        const it = SHOP.find((x) => x.id === (opts.body as { itemId: string }).itemId);
        if (!it) throw new Error('Mahsulot topilmadi');
        if (it.category !== 'boost' && s.owned.includes(it.id)) throw new Error('Sizda allaqachon bor');
        if (s.coins < it.priceCoins) throw new Error('Tangalar yetarli emas');
        s.coins -= it.priceCoins; s.owned.push(it.id); save(s);
        return { coins: s.coins };
      }
      case '/api/shop/equip': {
        const { itemId, on = true } = opts.body as { itemId: string; on?: boolean };
        const it = SHOP.find((x) => x.id === itemId);
        if (!it || !s.owned.includes(itemId)) throw new Error("Bu buyum sizda yo'q");
        if (it.category === 'frame') s.frame = on ? itemId : null;
        else if (it.category === 'badge') s.badge = on ? itemId : null;
        else if (it.gameSlug) { if (on) s.skins[it.gameSlug] = itemId; else delete s.skins[it.gameSlug]; }
        save(s);
        return { frame: s.frame, badge: s.badge, skins: s.skins };
      }
      case '/api/daily/word/hint': {
        const k = s.owned.indexOf('hint_daily');
        if (k < 0) throw new Error("«Harf ochish» qolmagan — do'kondan oling");
        if (s.hints.length >= 2) throw new Error("Kuniga ko'pi bilan 2 ta harf ochiladi");
        const pos = [0, 1, 2, 3, 4].find((i) => !s.hints.includes(i))!;
        s.owned.splice(k, 1); s.hints.push(pos); save(s);
        return daily(s.guesses, s);
      }
      case '/api/admin/words/misses':
        if (opts.method && opts.method !== 'GET') throw new Error("Demo rejimda o'zgarishlar saqlanmaydi");
        return { misses: [{ word: 'qo\'g\'irchoqboz', count: 4 }, { word: 'telefonchi', count: 2 }] };
      case '/api/admin/words':
        if (opts.method && opts.method !== 'GET') throw new Error("Demo rejimda o'zgarishlar saqlanmaydi");
        return path.includes('zanjir') ? { game: 'zanjir', builtIn: 106877, words: [] } : { game: 'soztop', builtIn: 1006, words: [{ id: 2, word: 'kosmik kema' }, { id: 1, word: 'samovar' }] };
      case '/api/admin/groups': {
        const d = (n: number) => new Date(Date.now() + n * 86400_000).toISOString();
        return { settings: { enabled: true, monthlyStars: 100, dailyCoins: 100, trialDays: 3 }, groups: [
          { id: -1001, title: "Do'stlar so'z o'yini", username: 'dostlar_soz', isFree: true, paidUntil: null, access: 'free', until: null },
          { id: -1002, title: 'Fizmat 11-B', username: null, isFree: false, paidUntil: null, access: 'paid', until: d(18), plan: 'stars', owner: { id: 5, name: 'Sardor', username: 'sardor' } },
          { id: -1005, title: 'Navoiy kitobxonlari', username: null, isFree: false, paidUntil: null, access: 'paid', until: d(0.4), plan: 'coins', owner: { id: 6, name: 'Malika', username: null } },
          { id: -1003, title: 'Samarqand bilimdonlari', username: 'sam_bilim', isFree: false, paidUntil: null, access: 'trial', until: d(2) },
          { id: -1004, title: 'IT Park rezidentlari', username: null, isFree: false, paidUntil: d(-3), access: 'expired', until: d(-3) },
          { id: -1006, title: 'Kazino bonuslari', username: 'kazino_demo', isFree: false, isBlocked: true, addedBy: { id: 777, name: 'Anonim', username: null }, paidUntil: null, access: 'blocked', until: null },
        ] };
      }
      case '/api/tournaments':
        return { tournaments: demoTournaments() };
      case '/api/admin/tournaments':
        return { games: ['quiz', 'bayroq', 'matematika', 'soz', 'maqol', 'emoji', 'bolta'], tournaments: demoTournaments().map((t) => ({ ...t, starsCollected: t.players * t.entryFeeStars })) };
      case '/api/groups/mine':
        return { globalRank: { rank: 42, score: 750 }, groups: [
          { id: -1, title: 'Fizmat 11-B', myRank: 2, myPoints: 640, rows: people.slice(0, 5).map((name, i) => ({ rank: i + 1, id: 300 + i, name, score: 900 - i * 130 })) },
        ] };
      case '/api/arcade/bolta/start': {
        const seed = 1 + Math.floor(Math.random() * 2_000_000_000);
        demoRuns.set(String(seed), seed);
        return { runId: String(seed), seed };
      }
      case '/api/arcade/bolta/finish': {
        const b = opts.body as { runId: string; taps: BoltaTap[] };
        const seed = demoRuns.get(b.runId);
        if (!seed) throw new Error("O'yin topilmadi");
        demoRuns.delete(b.runId);
        const r = boltaReplay(seed, b.taps);
        if (!r.ok) throw new Error(r.error);
        const prev = Number(localStorage.getItem('bilimdon-demo-bolta') ?? 0);
        if (r.score > prev) localStorage.setItem('bilimdon-demo-bolta', String(r.score));
        return { score: r.score, death: r.death, best: Math.max(prev, r.score), isRecord: r.score > prev, points: Math.min(50, Math.floor(r.score / 4)), coins: 0 };
      }
      case '/api/admin/stats':
        return { users: 12840, newToday: 214, active24h: 3120, premium: 386, banned: 12, groups: 642, paidGroups: 57, payments: 1180, stars: 96400, online: 128 };
      case '/api/admin/users':
        return { page: 0, hasMore: false, users: people.map((name, i) => ({
          id: 100200 + i, firstName: name, username: name.toLowerCase(), coins: 1500 - i * 120, level: 9 - (i % 5), isPremium: i % 4 === 0,
          premiumUntil: i % 4 === 0 ? new Date(Date.now() + 20 * 86400_000).toISOString() : null, isBanned: i === 7, isAdmin: false, lastSeenAt: new Date().toISOString(),
        })) };
      case '/api/admin/shop':
        return { items: [
          { id: 'frame_silver', category: 'frame', title: 'Kumush ramka', priceCoins: 300, priceStars: null, isActive: true },
          { id: 'frame_gold', category: 'frame', title: 'Oltin ramka', priceCoins: 800, priceStars: null, isActive: true },
          { id: 'boost_5050', category: 'boost', title: '50/50', priceCoins: 50, priceStars: null, isActive: true },
          { id: 'coins_500', category: 'coins', title: '500 tanga', priceCoins: null, priceStars: 50, isActive: true },
          { id: 'coins_1200', category: 'coins', title: '1200 tanga (+20%)', priceCoins: null, priceStars: 100, isActive: true },
        ] };
      case '/api/admin/settings':
        return { economy: { dailyCoinCap: 500, referralRewardCoins: 100, premiumMonthlyStars: 150 },
          subscription: { enabled: true, checkInGroups: false, exemptTelegramPremium: false, exemptAppPremium: true }, channels: [{ id: 1, title: 'Bilimdon yangiliklari', username: 'bilimdon_news', chatId: -1001 }],
          groupAccess: { enabled: true, monthlyStars: 100, dailyCoins: 100, trialDays: 3 },
          timing: { answerSec: { quiz: 3, bayroq: 3, matematika: 3, soz: 3, maqol: 3, emoji: 3, ugc: 3 }, pauseSec: 3, voteSec: 12, soztopSec: 120, zanjirTurnSec: 20, zanjirJoinSec: 40 } };
      case '/api/payments/invoice': throw new Error("Stars to'lovi faqat Telegram ichida ishlaydi");
      case '/api/sessions': throw new Error("Onlayn duel uchun backend kerak. Demo'da bot bilan o'ynang.");
      case '/api/sessions/join-code': throw new Error("Kod topilmadi yoki o'yin allaqachon boshlangan");
      default:
        if (p.startsWith('/api/games/') && p.endsWith('/favorite')) {
          const slug = p.split('/')[3]!;
          s.favs = s.favs.includes(slug) ? s.favs.filter((x) => x !== slug) : [...s.favs, slug]; save(s);
          return { favoriteGames: s.favs };
        }
        if (p.startsWith('/api/tournaments/') && !p.endsWith('/join')) {
          const t = demoTournaments().find((x) => x.id === Number(p.split('/')[3])) ?? demoTournaments()[0]!;
          return { tournament: t, playLink: 'https://t.me/', standings: people.slice(0, 8).map((name, i) => ({ rank: i + 1, id: 500 + i, name, score: t.mode === 'best' ? 180 - i * 17 : 10 - Math.floor(i / 2), timeMs: 9000 + i * 1300 })) };
        }
        if (p.endsWith('/join')) throw new Error("Demo rejimda qo'shilib bo'lmaydi — Telegram ichida oching");
        if (p.startsWith('/api/admin/')) throw new Error("Demo rejimda o'zgarishlar saqlanmaydi");
        throw new Error('Demo: mavjud emas');
    }
  })();
  return out as T;
}
