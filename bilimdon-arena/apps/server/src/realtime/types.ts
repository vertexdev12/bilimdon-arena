import type { GameEndReason } from '@bilimdon/shared';

export interface GameOutcome {
  /** g'olib o'rindiq (0/1), durangda null */
  winnerSeat: number | null;
  reason: GameEndReason;
}

/**
 * Real-time o'yin adapteri. Yangi stol o'yini (shashka, ludo, uno...) qo'shish uchun
 * shu interfeysni amalga oshirib, `realtime/games/index.ts`dagi ro'yxatga qo'shish kifoya.
 * Barcha qoidalar SERVERDA tekshiriladi — klient faqat "niyat" yuboradi.
 */
export interface RealtimeGame<S = unknown> {
  slug: string;
  seats: number;
  init(now: number): S;
  /** o'yin boshlanganda (barcha o'rindiqlar to'lganda) */
  start?(state: S, now: number): S;
  /** noto'g'ri yurishda Error tashlaydi */
  applyMove(state: S, seat: number, move: unknown, now: number): S;
  /** o'yin tabiiy yakunlangan bo'lsa natija */
  outcome(state: S): GameOutcome | null;
  /** vaqt tugashini tekshirish (taymerli o'yinlar) */
  checkTimeout?(state: S, now: number): GameOutcome | null;
  /** klientga yuboriladigan holat (yashirin ma'lumotlarsiz, masalan UNO kartalari) */
  publicState(state: S, now: number): unknown;
  /** keyin DB ga yoziladigan qo'shimcha ma'lumot */
  onFinish?(state: S, outcome: GameOutcome): S;
}
