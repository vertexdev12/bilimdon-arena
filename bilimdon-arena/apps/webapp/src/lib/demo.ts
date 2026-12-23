/** Demo rejim: backend'siz Vercel preview'da UI va o'yinlarni ko'rsatish uchun. Ma'lumotlar haqiqiy emas. */
import { DAILY_WORDS, dailyKey, dailyWordIndex, isValidGuessShape, normalizeUz, scoreGuess, GAMES, boltaReplay, type BoltaTap } from '@bilimdon/shared';

const KEY = `bilimdon-demo-${dailyKey()}`;
const load = (): { guesses: string[]; coins: number; favs: string[]; owned: string[] } =>
  JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { guesses: [], coins: 750, favs: ['quiz', 'shaxmat'], owned: [] };
const save = (s: ReturnType<typeof load>) => localStorage.setItem(KEY, JSON.stringify(s));

const demoRuns = new Map<string, number>();
const demoTournaments = () => {
  const h = 3600_000, now = Date.now();
  return [
    { id: 1, title: 'Bayroq kubogi', gameSlug: 'bayroq', gameTitle: 'Bayroq', emoji: '🚩', startsAt: new Date(now - 2 * h).toISOString(), endsAt: new Date(now + 20 * h).toISOString(),
      phase: 'running' as const, entryFeeStars: 25, prizes: [{ place: 1, coins: 2000, premiumDays: 30 }, { place: 2, coins: 1000 }, { place: 3, coins: 500 }],
      sponsorName: null, mode: 'single' as const, players: 48, me: { joined: false, played: false, score: 0, place: null } },
    { id: 2, title: 'Bolta haftaligi', gameSlug: 'bolta', gameTitle: 'Bolta', emoji: '🪓', startsAt: new Date(now + 5 * h).toISOString(), endsAt: new Date(now + 7 * 24 * h).toISOString(),
      phase: 'upcoming' as const, entryFeeStars: 0, prizes: [{ place: 1, coins: 1000, premiumDays: 7 }], sponsorName: 'Kitob uyi', mode: 'best' as const, players: 12,
      me: { joined: true, played: false, score: 0, place: null } },
  ];
};
const people = ['Dilnoza', 'Jasur', 'Malika', 'Sardor', 'Nodira', 'Bekzod', 'Shahzoda', 'Otabek', 'Gulnora', 'Aziz'];
const groups = ['Fizmat 11-B', 'Samarqand bilimdonlari', 'IT Park rezidentlari', 'Navoiy kitobxonlari', 'Toshkent shaxmatchilari', 'Andijon olimpiadachilari'];

function daily(guesses: string[]) {
  const answer = DAILY_WORDS[dailyWordIndex()]!;
  const solved = guesses.some((g) => normalizeUz(g) === answer);
  return { day: dailyKey(), maxTries: 6, solved, rows: guesses.map((g) => ({ guess: g, marks: scoreGuess(answer, g) })), answer: solved || guesses.length >= 6 ? answer : null };
}

export async function demoApi<T>(path: string, opts: { method?: string; body?: unknown }): Promise<T> {
  await new Promise((r) => setTimeout(r, 120));
  const s = load();
  const p = path.split('?')[0];
  const out = ((): unknown => {
    switch (p) {
      case '/api/me':
        return {
          user: { id: 1, firstName: 'Mehmon', username: null, photoUrl: null, coins: s.coins, xp: 1340, level: 4, streakDays: 3, ratingChess: 1284, ratingXo: 1190, frame: 'frame_gold', isPremium: false, favoriteGames: s.favs, isAdmin: true },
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
      case '/api/quests':
        return { streakDays: 3, quests: [
          { id: 'play3', title: "3 ta o'yin o'ynang", progress: 1, goal: 3, reward: 30 },
          { id: 'daily_word', title: "Kunlik so'zni toping", progress: daily(s.guesses).solved ? 1 : 0, goal: 1, reward: 20 },
        ] };
      case '/api/daily/word': return daily(s.guesses);
      case '/api/daily/word/guess': {
        const g = normalizeUz((opts.body as { guess: string }).guess);
        if (!isValidGuessShape(g)) throw new Error("5 ta harfli so'z kiriting");
        s.guesses.push(g); save(s);
        return daily(s.guesses);
      }
      case '/api/referrals':
        return { link: 'https://t.me/BilimdonArenaBot/play?startapp=r_1', invited: 4, qualified: 2, pending: [{ games: 1, seconds: 95 }, { games: 2, seconds: 150 }],
          milestones: [{ friends: 3, title: "3 do'st: Sandiq + emoji" }, { friends: 5, title: "5 do'st: 3 kun Premium" }] };
      case '/api/shop':
        return { coins: s.coins, owned: s.owned.map((itemId) => ({ itemId })), items: [
          { id: 'frame_silver', category: 'frame', gameSlug: null, title: 'Kumush ramka', priceCoins: 300, priceStars: null, allowedInTournaments: true },
          { id: 'frame_gold', category: 'frame', gameSlug: null, title: 'Oltin ramka', priceCoins: 800, priceStars: null, allowedInTournaments: true },
          { id: 'frame_neon', category: 'frame', gameSlug: null, title: 'Neon ramka', priceCoins: 1200, priceStars: null, allowedInTournaments: true },
          { id: 'frame_fire', category: 'frame', gameSlug: null, title: 'Olov ramka', priceCoins: 2000, priceStars: null, allowedInTournaments: true },
          { id: 'badge_brain', category: 'badge', gameSlug: null, title: 'Animatsiyali "Bilimdon" nishoni', priceCoins: 600, priceStars: null, allowedInTournaments: true },
          { id: 'skin_chess_marble', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Marmar taxta', priceCoins: 700, priceStars: null, allowedInTournaments: true },
          { id: 'boost_5050', category: 'boost', gameSlug: 'quiz', title: '50/50', priceCoins: 50, priceStars: null, allowedInTournaments: false },
          { id: 'boost_freeze', category: 'boost', gameSlug: 'quiz', title: "Vaqtni to'xtatish (5s)", priceCoins: 70, priceStars: null, allowedInTournaments: false },
        ], starsProducts: [
          { sku: 'coins_500', title: '500 tanga', description: '', stars: 50 },
          { sku: 'coins_1200', title: '1200 tanga (+20%)', description: '', stars: 100 },
          { sku: 'coins_3000', title: '3000 tanga (+50%)', description: '', stars: 200 },
          { sku: 'premium_month', title: 'Bilimdon Premium (1 oy)', description: 'Batafsil statistika, cheksiz shaxsiy testlar, VIP belgi', stars: 150, recurring: true },
          { sku: 'premium_gift_month', title: "Premium sovg'a (1 oy)", description: "Do'stingizga 30 kunlik Premium", stars: 150, giftable: true },
        ] };
      case '/api/shop/buy': {
        const id = (opts.body as { itemId: string }).itemId;
        const price = { frame_silver: 300, frame_gold: 800, frame_neon: 1200, frame_fire: 2000, badge_brain: 600, skin_chess_marble: 700, boost_5050: 50, boost_freeze: 70 }[id] ?? 0;
        if (s.coins < price) throw new Error('Tangalar yetarli emas');
        s.coins -= price; s.owned.push(id); save(s);
        return { coins: s.coins };
      }
      case '/api/admin/words':
        if (opts.method && opts.method !== 'GET') throw new Error("Demo rejimda o'zgarishlar saqlanmaydi");
        return path.includes('zanjir') ? { game: 'zanjir', builtIn: 30334, words: [] } : { game: 'soztop', builtIn: 1006, words: [{ id: 2, word: 'kosmik kema' }, { id: 1, word: 'samovar' }] };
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
        return { users: 12840, newToday: 214, active24h: 3120, premium: 386, banned: 12, groups: 642, payments: 1180, stars: 96400, online: 128 };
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
          subscription: { enabled: false, checkInGroups: false, exemptTelegramPremium: false, exemptAppPremium: true }, channels: [],
          timing: { answerSec: { quiz: 3, bayroq: 3, matematika: 3, soz: 3, maqol: 3, emoji: 3, ugc: 3 }, pauseSec: 3, voteSec: 12, soztopSec: 120, zanjirTurnSec: 20, zanjirJoinSec: 40 } };
      case '/api/payments/invoice': throw new Error("Stars to'lovi faqat Telegram ichida ishlaydi");
      case '/api/sessions': throw new Error("Onlayn duel uchun backend kerak. Demo'da bot bilan o'ynang.");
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
