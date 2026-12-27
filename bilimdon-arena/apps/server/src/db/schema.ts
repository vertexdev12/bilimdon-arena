/**
 * Ma'lumotlar bazasi sxemasi (PostgreSQL, Drizzle ORM).
 * SQL migratsiya: `npm run db:generate` -> apps/server/drizzle/*.sql
 * Pul/ball/balans bilan bog'liq barcha ustunlar FAQAT server tomonidan yoziladi.
 */
import {
  pgTable, bigint, text, integer, boolean, timestamp, jsonb, serial, bigserial,
  primaryKey, uniqueIndex, index, date,
} from 'drizzle-orm/pg-core';

const tgId = (name: string) => bigint(name, { mode: 'number' });
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// ───────────────────────── Foydalanuvchilar va guruhlar ─────────────────────────
export const users = pgTable('users', {
  id: tgId('id').primaryKey(), // Telegram user id
  username: text('username'),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name'),
  languageCode: text('language_code'),
  photoUrl: text('photo_url'),
  isTgPremium: boolean('is_tg_premium').notNull().default(false),
  premiumUntil: timestamp('premium_until', { withTimezone: true }), // ilova Premium'i
  coins: integer('coins').notNull().default(0),
  xp: integer('xp').notNull().default(0),
  level: integer('level').notNull().default(1),
  ratingChess: integer('rating_chess').notNull().default(1200),
  ratingXo: integer('rating_xo').notNull().default(1200),
  streakDays: integer('streak_days').notNull().default(0),
  lastActiveDay: date('last_active_day'),
  referredBy: tgId('referred_by'),
  equippedFrame: text('equipped_frame'),
  /** taqilgan nishon (do'kondan), masalan badge_brain */
  equippedBadge: text('equipped_badge'),
  /** o'yin dizaynlari: o'yin slug → skin id */
  skins: jsonb('skins').$type<Record<string, string>>().notNull().default({}),
  favoriteGames: jsonb('favorite_games').$type<string[]>().notNull().default([]),
  isBanned: boolean('is_banned').notNull().default(false),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const groups = pgTable('groups', {
  id: tgId('id').primaryKey(), // Telegram chat id (manfiy)
  title: text('title').notNull(),
  username: text('username'),
  isActive: boolean('is_active').notNull().default(true),
  settings: jsonb('settings').$type<{ quizSubjects?: string[]; roundTimeSec?: number }>().notNull().default({}),
  /** Guruh obunasi: shu vaqtgacha to'langan */
  paidUntil: timestamp('paid_until', { withTimezone: true }),
  /** Admin bergan bepul kirish (hamkor guruhlar) */
  isFree: boolean('is_free').notNull().default(false),
  /** Admin bloklagan: bot bu guruhda umuman ishlamaydi (qayta qo'shilsa ham) */
  isBlocked: boolean('is_blocked').notNull().default(false),
  /** botni guruhga qo'shgan foydalanuvchi */
  addedBy: tgId('added_by'),
  createdAt: createdAt(),
});

/**
 * Guruh litsenziyasi: foydalanuvchi botni O'Z guruhida ishlatish uchun to'laydi.
 * plan='stars' — oylik Stars obunasi (paidUntil gacha); plan='coins' — har kuni 00:00 da tanga yechiladi.
 * groupId bo'sh bo'lsa — to'langan, lekin hali guruhga ulanmagan (bot guruhga qo'shilganda ulanadi).
 */
export const groupLicenses = pgTable('group_licenses', {
  id: serial('id').primaryKey(),
  ownerId: tgId('owner_id').notNull().references(() => users.id),
  groupId: tgId('group_id').unique(),
  plan: text('plan').notNull(), // stars | coins
  paidUntil: timestamp('paid_until', { withTimezone: true }),
  /** coins: oxirgi yechilgan kun (Toshkent vaqti) — shu kun 23:59 gacha faol */
  paidDay: date('paid_day'),
  /** coins: har kuni avtomatik yechish */
  autoRenew: boolean('auto_renew').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [index('group_licenses_owner_idx').on(t.ownerId)]);

export const groupMembers = pgTable('group_members', {
  groupId: tgId('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  userId: tgId('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  pointsTotal: integer('points_total').notNull().default(0),
  gamesPlayed: integer('games_played').notNull().default(0),
  lastPlayedAt: timestamp('last_played_at', { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] })]);

// ───────────────────────── Majburiy obuna va sozlamalar ─────────────────────────
export const mandatoryChannels = pgTable('mandatory_channels', {
  id: serial('id').primaryKey(),
  chatId: tgId('chat_id').notNull().unique(), // -100...
  username: text('username'), // @kanal (havola uchun)
  title: text('title').notNull(),
  inviteLink: text('invite_link'),
  isActive: boolean('is_active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
  createdAt: createdAt(),
});

/** kalit-qiymat sozlamalar: subscription, economy, sponsors ... */
/** Admin qo'shgan so'zlar: 'krokodil' — So'z top uchun, 'zanjir' — So'z zanjiri lug'atiga qo'shimcha */
export const gameWords = pgTable('game_words', {
  id: serial('id').primaryKey(),
  game: text('game').notNull(),
  word: text('word').notNull(),
  addedBy: tgId('added_by'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('game_words_uq').on(t.game, t.word)]);

/** So'z zanjirida lug'atda topilmagan so'zlar: admin ko'rib chiqib bir bosishda lug'atga qo'shadi */
export const wordMisses = pgTable('word_misses', {
  game: text('game').notNull(),
  word: text('word').notNull(),
  count: integer('count').notNull().default(1),
  lastChatId: tgId('last_chat_id'),
  lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.game, t.word] }), index('word_misses_count_idx').on(t.game, t.count)]);

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ───────────────────────── O'yinlar ─────────────────────────
export const gameTypes = pgTable('game_types', {
  slug: text('slug').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(), // intellect | board | arcade
  surface: text('surface').notNull(), // chat | miniapp | hybrid
  status: text('status').notNull().default('planned'), // live | beta | planned
  isEnabled: boolean('is_enabled').notNull().default(true),
  config: jsonb('config').notNull().default({}),
});

export const gameSessions = pgTable('game_sessions', {
  id: text('id').primaryKey(), // qisqa url-xavfsiz id (start_param uchun)
  gameSlug: text('game_slug').notNull().references(() => gameTypes.slug),
  chatId: tgId('chat_id'), // guruhdan chaqirilgan bo'lsa
  chatMessageId: integer('chat_message_id'),
  createdBy: tgId('created_by').notNull().references(() => users.id),
  tournamentId: integer('tournament_id'),
  status: text('status').notNull().default('waiting'), // waiting | active | finished | cancelled
  endReason: text('end_reason'), // normal | resign | timeout | abandoned | draw_agreed
  winnerUserId: tgId('winner_user_id'),
  state: jsonb('state'),
  /** 6 xonali qo'shilish kodi (havola o'rniga kod aytib qo'shilish uchun); faqat kutilayotgan o'yinda ishlaydi */
  joinCode: text('join_code'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('game_sessions_status_idx').on(t.status), index('game_sessions_join_code_idx').on(t.joinCode), index('game_sessions_chat_idx').on(t.chatId), index('game_sessions_creator_idx').on(t.createdBy, t.status)]);

export const sessionPlayers = pgTable('session_players', {
  sessionId: text('session_id').notNull().references(() => gameSessions.id, { onDelete: 'cascade' }),
  userId: tgId('user_id').notNull().references(() => users.id),
  seat: integer('seat').notNull().default(0),
  score: integer('score').notNull().default(0),
  result: text('result'), // win | loss | draw
  joinedAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.sessionId, t.userId] }), index('session_players_user_idx').on(t.userId)]);

export const chessGames = pgTable('chess_games', {
  sessionId: text('session_id').primaryKey().references(() => gameSessions.id, { onDelete: 'cascade' }),
  whiteId: tgId('white_id'),
  blackId: tgId('black_id'),
  fen: text('fen').notNull(),
  pgn: text('pgn').notNull().default(''),
  timeControlSec: integer('time_control_sec').notNull().default(300),
  incrementSec: integer('increment_sec').notNull().default(3),
  whiteMs: integer('white_ms').notNull(),
  blackMs: integer('black_ms').notNull(),
  result: text('result'), // 1-0 | 0-1 | 1/2-1/2
});

// ───────────────────────── Quiz va UGC ─────────────────────────
export const quizzes = pgTable('quizzes', {
  id: serial('id').primaryKey(),
  slug: text('slug').unique(),
  title: text('title').notNull(),
  subject: text('subject').notNull(), // tarix | matematika | geografiya | bayroq | maqol | custom
  ownerId: tgId('owner_id').references(() => users.id), // null = tizim
  isPublic: boolean('is_public').notNull().default(true),
  inviteCode: text('invite_code').unique(), // UGC yopiq havola
  timeLimitSec: integer('time_limit_sec').notNull().default(10),
  createdAt: createdAt(),
});

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  quizId: integer('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  correctIndex: integer('correct_index').notNull(),
  explanation: text('explanation'),
  mediaUrl: text('media_url'),
  difficulty: integer('difficulty').notNull().default(1),
}, (t) => [index('questions_quiz_idx').on(t.quizId)]);

/** UGC testlar: kim yaratgan va qaysi guruh/kanalda o'tkazishga ruxsat */
export const userCustomQuizzes = pgTable('user_custom_quizzes', {
  id: serial('id').primaryKey(),
  userId: tgId('user_id').notNull().references(() => users.id),
  quizId: integer('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  allowedChatId: tgId('allowed_chat_id'), // null = faqat havola orqali
  timesPlayed: integer('times_played').notNull().default(0),
  createdAt: createdAt(),
});

// ───────────────────────── Turnirlar ─────────────────────────
export const tournaments = pgTable('tournaments', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  gameSlug: text('game_slug').notNull().references(() => gameTypes.slug),
  kind: text('kind').notNull().default('timed'), // timed | daily_challenge | sponsored
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('scheduled'), // scheduled | finished | cancelled (running = startsAt..endsAt oralig'i)
  entryFeeCoins: integer('entry_fee_coins').notNull().default(0),
  /** kirish narxi Telegram Stars'da (0 — bepul). Admin belgilaydi */
  entryFeeStars: integer('entry_fee_stars').notNull().default(0),
  /** savollar to'plami uchun seed — hamma qatnashchiga bir xil savollar */
  seed: integer('seed').notNull().default(0),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  prizes: jsonb('prizes').$type<{ place: number; coins?: number; premiumDays?: number; stars?: number; item?: string }[]>().notNull().default([]),
  /** bitta o'yinchi uchun maksimal urinishlar (1–5); eng yaxshi natija hisoblanadi */
  maxAttempts: integer('max_attempts').notNull().default(5),
  boostsAllowed: boolean('boosts_allowed').notNull().default(false), // rasmiy turnirlarda adolat
  // homiy / o'quv markazi brendlash
  sponsorName: text('sponsor_name'),
  sponsorLogoUrl: text('sponsor_logo_url'),
  sponsorUrl: text('sponsor_url'),
  createdAt: createdAt(),
});

export const tournamentEntries = pgTable('tournament_entries', {
  tournamentId: integer('tournament_id').notNull().references(() => tournaments.id, { onDelete: 'cascade' }),
  userId: tgId('user_id').notNull().references(() => users.id),
  score: integer('score').notNull().default(0),
  /** teng ochkoda tezroq bo'lgan yuqorida (ms) */
  timeMs: integer('time_ms').notNull().default(0),
  /** savolli turnirda bitta urinish: boshlangan zahoti true */
  played: boolean('played').notNull().default(false),
  /** Stars bilan kirgan bo'lsa — qaytarish (refund) uchun */
  chargeId: text('charge_id'),
  /** ishlatilgan urinishlar */
  attempts: integer('attempts').notNull().default(0),
  /** ruxsat etilgan urinishlar (pullik turnirda har to'lov +1, maksimum tournaments.maxAttempts) */
  allowedAttempts: integer('allowed_attempts').notNull().default(1),
  /** barcha Stars to'lovlari (bekor qilinsa qaytarish uchun) */
  chargeIds: jsonb('charge_ids').$type<string[]>().notNull().default([]),
  place: integer('place'),
  joinedAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.tournamentId, t.userId] })]);

// ───────────────────────── Iqtisod ─────────────────────────
export const coinTransactions = pgTable('coin_transactions', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: tgId('user_id').notNull().references(() => users.id),
  amount: integer('amount').notNull(), // + kirim, - chiqim
  balanceAfter: integer('balance_after').notNull(),
  reason: text('reason').notNull(), // game_reward | purchase | stars_topup | referral | milestone | daily | refund
  refType: text('ref_type'),
  refId: text('ref_id'),
  idempotencyKey: text('idempotency_key').unique(), // ikki marta yozilmasligi uchun
  createdAt: createdAt(),
}, (t) => [index('coin_tx_user_idx').on(t.userId)]);

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: tgId('user_id').notNull().references(() => users.id),
  telegramChargeId: text('telegram_charge_id').notNull().unique(),
  payload: text('payload').notNull(),
  product: text('product').notNull(),
  stars: integer('stars').notNull(),
  isRecurring: boolean('is_recurring').notNull().default(false),
  subscriptionExpiresAt: timestamp('subscription_expires_at', { withTimezone: true }),
  status: text('status').notNull().default('paid'), // paid | refunded
  createdAt: createdAt(),
});

export const shopItems = pgTable('shop_items', {
  id: text('id').primaryKey(), // sku: frame_gold, skin_chess_neon, boost_5050 ...
  category: text('category').notNull(), // frame | badge | skin | boost | coins | premium
  gameSlug: text('game_slug'), // o'yinga xos bo'lim (null = umumiy)
  title: text('title').notNull(),
  description: text('description'),
  priceCoins: integer('price_coins'),
  priceStars: integer('price_stars'),
  payload: jsonb('payload').notNull().default({}), // {coins: 500} | {premiumDays: 30} ...
  allowedInTournaments: boolean('allowed_in_tournaments').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
});

export const userItems = pgTable('user_items', {
  userId: tgId('user_id').notNull().references(() => users.id),
  itemId: text('item_id').notNull().references(() => shopItems.id),
  quantity: integer('quantity').notNull().default(1),
  equipped: boolean('equipped').notNull().default(false),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  acquiredAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.itemId] })]);

// ───────────────────────── Referal (anti-cheat) ─────────────────────────
export const referrals = pgTable('referrals', {
  id: serial('id').primaryKey(),
  referrerId: tgId('referrer_id').notNull().references(() => users.id),
  referredId: tgId('referred_id').notNull().unique().references(() => users.id),
  status: text('status').notNull().default('pending'), // pending | qualified | rejected
  qualifiedGames: integer('qualified_games').notNull().default(0),
  playSeconds: integer('play_seconds').notNull().default(0),
  rejectReason: text('reject_reason'),
  qualifiedAt: timestamp('qualified_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('referrals_referrer_idx').on(t.referrerId)]);

// ───────────────────────── Reytinglar ─────────────────────────
/**
 * Universal reyting jadvali.
 * scope: global | weekly | game | group (guruh ichidagi MVP) | group_league (guruhlar ligasi)
 * period: 'all' | '2026-W51' ;  subjectId: user id yoki (group_league uchun) guruh id
 */
export const leaderboards = pgTable('leaderboards', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  scope: text('scope').notNull(),
  period: text('period').notNull(),
  gameSlug: text('game_slug').notNull().default(''),
  groupId: tgId('group_id').notNull().default(0),
  subjectId: tgId('subject_id').notNull(),
  score: integer('score').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('leaderboards_uq').on(t.scope, t.period, t.gameSlug, t.groupId, t.subjectId),
  index('leaderboards_rank_idx').on(t.scope, t.period, t.gameSlug, t.groupId, t.score),
]);

// ───────────────────────── Kunlik ─────────────────────────
export const dailyProgress = pgTable('daily_progress', {
  userId: tgId('user_id').notNull().references(() => users.id),
  day: date('day').notNull(),
  wordGuesses: jsonb('word_guesses').$type<string[]>().notNull().default([]),
  wordSolved: boolean('word_solved').notNull().default(false),
  gamesPlayed: integer('games_played').notNull().default(0),
  coinsEarned: integer('coins_earned').notNull().default(0),
  /** kunlik so'zda ochilgan harflar o'rni (do'kondagi maslahat) */
  wordHints: jsonb('word_hints').$type<number[]>().notNull().default([]),
  questsClaimed: jsonb('quests_claimed').$type<string[]>().notNull().default([]),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]);

// ───────────────────────── Vazifalar va sovrinlar ─────────────────────────
/** Admin qo'shgan "kanalga obuna bo'ling" vazifalari (bir martalik mukofot) */
export const channelTasks = pgTable('channel_tasks', {
  id: serial('id').primaryKey(),
  chatId: tgId('chat_id').notNull(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  rewardCoins: integer('reward_coins').notNull().default(50),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
});

export const channelTaskClaims = pgTable('channel_task_claims', {
  taskId: integer('task_id').notNull().references(() => channelTasks.id, { onDelete: 'cascade' }),
  userId: tgId('user_id').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.taskId, t.userId] })]);

/** Turnirdagi Telegram Stars sovrinlari: bot Stars'ni avtomatik o'tkaza olmaydi — admin to'laydi va belgilaydi */
export const starPrizes = pgTable('star_prizes', {
  id: serial('id').primaryKey(),
  userId: tgId('user_id').notNull().references(() => users.id),
  tournamentId: integer('tournament_id').notNull().references(() => tournaments.id),
  place: integer('place').notNull(),
  stars: integer('stars').notNull(),
  status: text('status').notNull().default('pending'), // pending | paid
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('star_prizes_uq').on(t.tournamentId, t.userId)]);
