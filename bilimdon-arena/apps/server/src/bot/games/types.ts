import type { GameSpec } from '../rounds/types';

export interface ChatGameContext { chatId: number; /** buyruqdan keyingi matn: "/quiz qiyin" → "qiyin" */ arg: string }

/**
 * Guruh chatidagi bitta o'yin. Buyruqlari @bilimdon/shared registry'dan olinadi.
 * O'yinni olib tashlash: shu papkadagi faylni o'chirib, index.ts dagi ro'yxatdan chiqaring.
 */
export interface ChatGame {
  slug: string;
  build(ctx: ChatGameContext): GameSpec | Promise<GameSpec>;
}
