/**
 * O'yinlar katalogi — yagona manba (server, bot va Mini App shu ro'yxatdan foydalanadi).
 * Yangi o'yin qo'shish = shu yerga yozuv + (chat bo'lsa) bot modul + (vizual bo'lsa) webapp komponent
 * + (real-time bo'lsa) server `RealtimeGame` adapteri.
 */
export type GameCategory = 'intellect' | 'board' | 'arcade';
/** chat — guruh chatining o'zida; miniapp — Mini App'da; hybrid — ikkalasida */
export type GameSurface = 'chat' | 'miniapp' | 'hybrid';
export type GameStatus = 'live' | 'beta';

export interface GameDef {
  slug: string;
  title: string;
  emoji: string;
  category: GameCategory;
  surface: GameSurface;
  status: GameStatus;
  /** guruhdagi buyruq(lar), "/" belgisisiz. Telegram buyruqlarida faqat a-z, 0-9, _ ruxsat. */
  commands: string[];
  minPlayers: number;
  maxPlayers: number;
  isQuiz?: boolean;
  description: string;
}

export const GAMES: GameDef[] = [
  // ── A) Intellektual — guruh chatida (bot) ──
  { slug: 'quiz', title: 'Viktorina', emoji: '🧠', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['quiz'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: "1000+ savol, 10 mavzu. Guruh mavzuga ovoz beradi. 10 raund, har biriga 3 soniya." },
  { slug: 'bayroq', title: 'Bayroq', emoji: '🚩', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['bayroq'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: "195 davlat bayrog'i, o'xshash bayroqlar bilan 4 variant. 10 raund." },
  { slug: 'matematika', title: 'Matematika', emoji: '➗', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['matematika', 'mat'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: '20 misol, har biriga 3 soniya — tobora qiyinlashadi.' },
  { slug: 'soz', title: "So'z o'yini", emoji: '🔤', category: 'intellect', surface: 'hybrid', status: 'live',
    commands: ['soz', 'soz_oyini'], minPlayers: 1, maxPlayers: 200,
    description: "Aralash harflardan so'z tuzing — birinchi yozgan yutadi. Mini App'da kunlik so'z." },
  { slug: 'maqol', title: 'Maqolni davom ettir', emoji: '📜', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['maqol'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: "O'zbek xalq maqolining davomini toping." },
  { slug: 'emoji', title: 'Emoji top', emoji: '😎', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['emoji'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: "Emojilar qaysi so'z yoki tushunchani bildiradi?" },
  { slug: 'ugc', title: 'Shaxsiy testlar', emoji: '✍️', category: 'intellect', surface: 'hybrid', status: 'beta',
    commands: ['mytest'], minPlayers: 1, maxPlayers: 200, isQuiz: true, description: "O'z savollaringiz bilan yopiq test." },
  { slug: 'soztop', title: "So'z top", emoji: '🎤', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['soztop', 'krokodil'], minPlayers: 3, maxPlayers: 200,
    description: "Boshlovchi so'zni aytmasdan tushuntiradi, guruh topadi. Topgan keyingi boshlovchi bo'ladi." },
  { slug: 'zanjir', title: "So'z zanjiri", emoji: '🔗', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['zanjir'], minPlayers: 2, maxPlayers: 30,
    description: "Oldingi so'zning oxirgi harfiga so'z ayting. 20 soniyada javob bermagan chiqib ketadi." },

  // ── B) Duel — Mini App (2 o'yinchi) ──
  { slug: 'shaxmat', title: 'Shaxmat', emoji: '♟️', category: 'board', surface: 'miniapp', status: 'live',
    commands: ['shaxmat'], minPlayers: 2, maxPlayers: 2, description: 'Taymerli shaxmat, taslim / durang taklifi.' },
  { slug: 'xo', title: 'X-O', emoji: '❌', category: 'board', surface: 'miniapp', status: 'live',
    commands: ['xo'], minPlayers: 2, maxPlayers: 2, description: 'Klassik krestik-nolik 3×3.' },
  { slug: 'shashka', title: 'Shashka', emoji: '⚫', category: 'board', surface: 'miniapp', status: 'live',
    commands: ['shashka'], minPlayers: 2, maxPlayers: 2, description: "Rus shashkasi: urish majburiy, damka uzoqqa yuradi. Taymerli duel." },
  { slug: 'billiard', title: 'Billiard', emoji: '🎱', category: 'board', surface: 'miniapp', status: 'live',
    commands: ['billiard'], minPlayers: 2, maxPlayers: 2, description: "8 sharli billiard: o'z guruhingizni (yaxlit/yo'l-yo'l) tushirib, oxirida 8-sharni." },

  // ── C) Arkada — Mini App (yakka, natija serverda tekshiriladi) ──
  { slug: 'bolta', title: 'Bolta', emoji: '🪓', category: 'arcade', surface: 'miniapp', status: 'live',
    commands: ['bolta'], minPlayers: 1, maxPlayers: 1,
    description: "Chinorni chap-o'ng tomondan kesing: shoxlardan, chaqmoqdan qoching, muzni ikki urib sindiring." },
];

export const getGame = (slug: string) => GAMES.find((g) => g.slug === slug);
export const findGameByCommand = (cmd: string) => GAMES.find((g) => g.commands.includes(cmd.toLowerCase()));
