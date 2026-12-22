/** Guruh chatidagi barcha raundli o'yinlar. Keraksiz o'yinni olib tashlash — shu ro'yxatdan chiqarish kifoya. */
import type { ChatGame } from './types';
import { quizGame } from './quiz';
import { flagsGame } from './flags';
import { mathGame } from './math';
import { wordsGame } from './words';
import { proverbsGame } from './proverbs';
import { emojiGame } from './emoji';
import { ugcGame } from './ugc';

export const CHAT_GAMES: ChatGame[] = [quizGame, flagsGame, mathGame, wordsGame, proverbsGame, emojiGame, ugcGame];
export type { ChatGame } from './types';
