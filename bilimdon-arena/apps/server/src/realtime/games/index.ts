import type { RealtimeGame } from '../types';
import { xoGame } from './xo';
import { chessGame } from './chess';
import { draughtsGame } from './draughts';
import { billiardGame } from './billiard';

/** Real-time (Mini App) o'yinlar reyestri. Shashka/Ludo/UNO shu yerga qo'shiladi. */
export const REALTIME_GAMES: Record<string, RealtimeGame<any>> = {
  [xoGame.slug]: xoGame,
  [chessGame.slug]: chessGame,
  [draughtsGame.slug]: draughtsGame,
  [billiardGame.slug]: billiardGame,
};
