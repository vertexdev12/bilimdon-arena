/** Guruh chatidagi raundli o'yinlar uchun umumiy turlar (Telegram'ga bog'liq emas). */

export interface ChoiceRound {
  kind: 'choice';
  /** HTML (esc qilingan) savol matni */
  prompt: string;
  options: string[];
  correct: number;
  /** Rasm (masalan bayroq). Yuborib bo'lmasa, fallback matn qo'shiladi */
  photo?: { url: string; fallback: string };
  explanation?: string;
  /** shu raund uchun alohida vaqt (ms) */
  ms?: number;
}

export interface TextRound {
  kind: 'text';
  prompt: string;
  /** qabul qilinadigan javoblar (normalizeUz bilan solishtiriladi) */
  answers: string[];
  hint?: string;
  ms?: number;
}

export type Round = ChoiceRound | TextRound;

export interface GameSpec {
  slug: string;
  title: string;
  emoji: string;
  rounds: Round[];
  /** raund uchun standart vaqt (ms) */
  roundMs: number;
  /** boshlanishdagi qo'shimcha izoh (HTML) */
  intro?: string;
  /** turnir o'yini bo'lsa — natija turnir jadvaliga yoziladi */
  tournamentId?: number;
  /** raundlar orasidagi tanaffus (ms); berilmasa dvigatel standarti */
  pauseMs?: number;
}

export interface Button { text: string; data: string }
export interface OutMessage { html: string; photo?: { url: string; fallbackHtml: string }; buttons?: Button[][] }
export interface SentRef { messageId: number; isPhoto: boolean }

/** Xabar yuborish/tahrirlash — testda soxta, ishda Telegram (telegram.ts) */
export interface Transport {
  send(chatId: number, msg: OutMessage): Promise<SentRef>;
  edit(chatId: number, ref: SentRef, msg: { html: string; buttons?: Button[][] }): Promise<void>;
}

export interface UserRef { id: number; first_name: string; last_name?: string }

export interface Standing {
  userId: number;
  name: string;
  correct: number;
  /** to'g'ri javoblarga ketgan umumiy vaqt — teng ballda kim tezroq bo'lsa yuqorida */
  totalMs: number;
  points: number;
  place: number;
}

export interface FinishInfo { chatId: number; spec: GameSpec; token: string; startedAt: number; standings: Standing[] }
