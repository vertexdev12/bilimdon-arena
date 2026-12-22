import type { GameSpec } from '../rounds/types';
import type { Rnd } from '../../content/random';

export interface ChatGameContext {
  chatId: number;
  /** buyruqdan keyingi matn: "/quiz qiyin" → "qiyin" */
  arg: string;
  /** turnir: seed'li tasodif — hamma uchun bir xil savollar (yaqinda tushganlar hisobga olinmaydi) */
  rnd?: Rnd;
}

/**
 * Guruh chatidagi bitta o'yin. Buyruqlari @bilimdon/shared registry'dan olinadi.
 * O'yinni olib tashlash: shu papkadagi faylni o'chirib, index.ts dagi ro'yxatdan chiqaring.
 */
export interface ChatGame {
  slug: string;
  build(ctx: ChatGameContext): GameSpec | Promise<GameSpec>;
}
