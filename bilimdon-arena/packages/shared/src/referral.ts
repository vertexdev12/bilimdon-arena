/**
 * Anti-cheat referal qoidasi.
 * Bonus faqat taklif qilingan do'st kamida 3 ta o'yinni OXIRIGACHA yakunlab,
 * jami >= 180 soniya o'ynagandan keyin beriladi. Taslim bo'lish va vaqt tugashi hisoblanmaydi.
 */
export type GameEndReason = 'normal' | 'resign' | 'timeout' | 'abandoned' | 'draw_agreed';

export const REFERRAL_MIN_GAMES = 3;
export const REFERRAL_MIN_SECONDS = 180;
/** bitta o'yin hisobga olinishi uchun minimal davomiylik — "bir zumda tugatish"ga qarshi */
export const REFERRAL_MIN_GAME_SECONDS = 20;

export interface ReferralProgress {
  qualifiedGames: number;
  playSeconds: number;
}

export function isCountableGame(reason: GameEndReason, durationSec: number): boolean {
  return (reason === 'normal' || reason === 'draw_agreed') && durationSec >= REFERRAL_MIN_GAME_SECONDS;
}

export function applyGameToProgress(p: ReferralProgress, reason: GameEndReason, durationSec: number): ReferralProgress {
  if (!isCountableGame(reason, durationSec)) return p;
  // bitta o'yindan ko'pi bilan 10 daqiqa hisoblanadi (AFK o'yinlarga qarshi)
  return { qualifiedGames: p.qualifiedGames + 1, playSeconds: p.playSeconds + Math.min(durationSec, 600) };
}

export const isReferralQualified = (p: ReferralProgress) =>
  p.qualifiedGames >= REFERRAL_MIN_GAMES && p.playSeconds >= REFERRAL_MIN_SECONDS;

export interface ReferralMilestone {
  friends: number;
  reward: { coins: number; premiumDays: number; item?: string };
  title: string;
}

export const REFERRAL_REWARD_PER_FRIEND = 100;
export const REFERRAL_MILESTONES: ReferralMilestone[] = [
  { friends: 3, title: "3 do'st: Sandiq + emoji", reward: { coins: 300, premiumDays: 1, item: 'chest_friends' } },
  { friends: 5, title: "5 do'st: 3 kun Premium", reward: { coins: 500, premiumDays: 3, item: 'emoji_pack_friends' } },
];
