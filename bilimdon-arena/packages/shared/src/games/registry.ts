/**
 * O'yinlar katalogi — yagona manba (server, bot va Mini App shu ro'yxatdan foydalanadi).
 * Yangi o'yin qo'shish = shu yerga yozuv + (chat bo'lsa) bot modul + (vizual bo'lsa) webapp komponent
 * + (real-time bo'lsa) server `RealtimeGame` adapteri.
 */
export type GameCategory = 'intellect' | 'board' | 'arcade';
/** chat — guruh chatining o'zida; miniapp — Mini App'da; hybrid — ikkalasida */
export type GameSurface = 'chat' | 'miniapp' | 'hybrid';
export type GameStatus = 'live' | 'beta' | 'planned';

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
  // ── A) Intellektual (MVP) ──
  { slug: 'soz', title: "So'z o'yini", emoji: '🔤', category: 'intellect', surface: 'hybrid', status: 'live',
    commands: ['soz', 'soz_oyini'], minPlayers: 1, maxPlayers: 200,
    description: "Guruhda aralashtirilgan harflardan so'z topish + Mini App'da kunlik 5 harfli so'z." },
  { slug: 'bayroq', title: 'Bayroq', emoji: '🚩', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['bayroq'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: 'Bayroqqa qarab davlatni toping. Tez javob — ko\'proq ball.' },
  { slug: 'quiz', title: 'Viktorina', emoji: '🧠', category: 'intellect', surface: 'chat', status: 'live',
    commands: ['quiz'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: 'Tarix, Matematika, Geografiya — 10 soniyalik taymer va speed bonus.' },
  { slug: 'maqol', title: 'Maqolni davom ettir', emoji: '📜', category: 'intellect', surface: 'chat', status: 'beta',
    commands: ['maqol'], minPlayers: 1, maxPlayers: 200, isQuiz: true,
    description: "O'zbek xalq maqolining davomini toping." },
  { slug: 'math_sprint', title: 'Matematika sprint', emoji: '➗', category: 'intellect', surface: 'miniapp', status: 'planned',
    commands: ['sprint'], minPlayers: 2, maxPlayers: 2, description: '60 soniyalik 1v1 hisob dueli.' },
  { slug: 'viloyat', title: 'Viloyatlar va xarita', emoji: '🗺️', category: 'intellect', surface: 'hybrid', status: 'planned',
    commands: ['viloyat'], minPlayers: 1, maxPlayers: 200, isQuiz: true, description: "Chegara yoki mashhur joydan viloyatni toping." },
  { slug: 'emoji', title: 'Emoji top', emoji: '😎', category: 'intellect', surface: 'chat', status: 'planned',
    commands: ['emoji'], minPlayers: 1, maxPlayers: 200, isQuiz: true, description: "Emoji orqali kino, qo'shiq yoki so'zni toping." },
  { slug: 'ugc', title: 'Shaxsiy testlar', emoji: '✍️', category: 'intellect', surface: 'hybrid', status: 'beta',
    commands: ['mytest'], minPlayers: 1, maxPlayers: 200, isQuiz: true, description: "O'z savollaringiz bilan yopiq test." },

  // ── B) Stol / strategiya / karta ──
  { slug: 'shaxmat', title: 'Shaxmat', emoji: '♟️', category: 'board', surface: 'miniapp', status: 'live',
    commands: ['shaxmat'], minPlayers: 2, maxPlayers: 2, description: 'Taymerli shaxmat, taslim / durang taklifi.' },
  { slug: 'xo', title: 'X-O', emoji: '❌', category: 'board', surface: 'miniapp', status: 'live',
    commands: ['xo'], minPlayers: 2, maxPlayers: 2, description: 'Klassik krestik-nolik 3×3.' },
  { slug: 'shashka', title: 'Shashka', emoji: '⚪', category: 'board', surface: 'miniapp', status: 'planned', commands: ['shashka'], minPlayers: 2, maxPlayers: 2, description: 'Rus shashkasi.' },
  { slug: 'quoridor', title: 'Quoridor', emoji: '🧱', category: 'board', surface: 'miniapp', status: 'planned', commands: ['quoridor'], minPlayers: 2, maxPlayers: 4, description: 'Devor qo\'yib raqibni to\'xtating.' },
  { slug: 'ludo', title: 'Ludo', emoji: '🎲', category: 'board', surface: 'miniapp', status: 'planned', commands: ['ludo'], minPlayers: 2, maxPlayers: 4, description: 'Klassik Ludo.' },
  { slug: 'jumanji', title: 'Jumanji', emoji: '🌴', category: 'board', surface: 'miniapp', status: 'planned', commands: ['jumanji'], minPlayers: 2, maxPlayers: 4, description: 'Sarguzasht stol o\'yini.' },
  { slug: 'uno', title: 'UNO', emoji: '🃏', category: 'board', surface: 'miniapp', status: 'planned', commands: ['uno'], minPlayers: 2, maxPlayers: 6, description: 'Rangli karta o\'yini.' },
  { slug: 'karta', title: 'Karta', emoji: '♠️', category: 'board', surface: 'miniapp', status: 'planned', commands: ['karta'], minPlayers: 2, maxPlayers: 4, description: 'Klassik karta o\'yini.' },

  // ── C) Arkada / sport ──
  { slug: 'tennis', title: 'Stol tennisi', emoji: '🏓', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
  { slug: 'bilyard', title: 'Rus bilyardi', emoji: '🎱', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
  { slug: 'sonar', title: 'Sonar', emoji: '📡', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
  { slug: 'shayba', title: 'Shayba', emoji: '🏒', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
  { slug: 'nishon', title: 'Nishon', emoji: '🎯', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
  { slug: 'penalti', title: 'Penalti', emoji: '⚽', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
  { slug: 'bomba', title: 'Bomba', emoji: '💣', category: 'arcade', surface: 'miniapp', status: 'planned', commands: [], minPlayers: 1, maxPlayers: 2, description: '' },
];

export const getGame = (slug: string) => GAMES.find((g) => g.slug === slug);
export const findGameByCommand = (cmd: string) => GAMES.find((g) => g.commands.includes(cmd.toLowerCase()));
