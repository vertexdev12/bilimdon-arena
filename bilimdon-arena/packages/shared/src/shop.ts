/** Do'kon buyumlarining ko'rinishi (server ham, Mini App ham shu ro'yxatdan foydalanadi). */

/** Nishonlar: ism yonida ko'rinadi (Mini App reytingi, profil va guruhdagi /reyting) */
export const BADGES: Record<string, string> = {
  badge_star: '⭐',
  badge_brain: '🧠',
  badge_fire: '🔥',
  badge_crown: '👑',
  badge_diamond: '💎',
};

export const badgeEmoji = (id: string | null | undefined) => (id ? BADGES[id] ?? '' : '');

/** Ramkalar: avatar atrofidagi halqa */
export const FRAMES = ['frame_silver', 'frame_gold', 'frame_neon', 'frame_aqua', 'frame_fire', 'frame_rainbow'] as const;

/** O'yin dizaynlari (skin): o'yin → mavjud skinlar */
export const SKINS: Record<string, { id: string; title: string; colors: [string, string] }[]> = {
  shaxmat: [
    { id: 'skin_chess_marble', title: 'Marmar taxta', colors: ['#EDEAE4', '#8E9AAB'] },
    { id: 'skin_chess_neon', title: 'Neon taxta', colors: ['#1C2C5C', '#0E8C8A'] },
  ],
  shashka: [
    { id: 'skin_draughts_wood', title: "Yog'och taxta", colors: ['#E9C99A', '#8A5A33'] },
  ],
  billiard: [
    { id: 'skin_billiard_red', title: 'Qizil movut', colors: ['#B3263A', '#6E1422'] },
    { id: 'skin_billiard_blue', title: "Ko'k movut", colors: ['#2F6FD0', '#173E80'] },
  ],
};

export const skinById = (id: string | null | undefined) => {
  for (const list of Object.values(SKINS)) for (const s of list) if (s.id === id) return s;
  return null;
};

/** Sarflanadigan buyumlar */
export const CONSUMABLES = {
  /** bir kun o'tkazib yuborilsa seriya uzilmaydi (avtomatik ishlatiladi) */
  streakShield: 'boost_streak',
  /** kunlik so'zda bitta harfni ochadi */
  dailyHint: 'hint_daily',
} as const;

/** Kunlik so'zda bir kunda ochiladigan harflar soni */
export const DAILY_MAX_HINTS = 2;
