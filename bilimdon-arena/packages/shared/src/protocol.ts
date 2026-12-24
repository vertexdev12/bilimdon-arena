/** WebSocket protokoli (Mini App ⇄ server). Barcha xabarlar JSON. */
import type { XoState } from './games/xo';

export type SessionStatus = 'waiting' | 'active' | 'finished' | 'cancelled';

export interface PlayerInfo {
  userId: number;
  name: string;
  seat: number; // 0 = oq / X, 1 = qora / O
}

export interface ChessPublicState {
  fen: string;
  pgn: string;
  turn: 'w' | 'b';
  clocksMs: [number, number];
  lastMove?: { from: string; to: string; san: string };
  drawOfferBy?: number | null;
  inCheck: boolean;
}

export interface SessionSnapshot {
  id: string;
  gameSlug: string;
  status: SessionStatus;
  chatId: number | null;
  players: PlayerInfo[];
  spectators: number;
  state: XoState | ChessPublicState | null;
  result?: { winnerUserId: number | null; reason: string } | null;
  serverTime: number;
  /** raqib kutilayotganda: do'st shu 6 xonali kod bilan qo'shiladi */
  joinCode?: string | null;
}

export type ClientMsg =
  | { t: 'join'; sessionId: string; asSpectator?: boolean }
  | { t: 'move'; sessionId: string; move: unknown }
  | { t: 'resign'; sessionId: string }
  | { t: 'offer_draw'; sessionId: string }
  | { t: 'accept_draw'; sessionId: string }
  | { t: 'ping' };

export type ServerMsg =
  | { t: 'hello'; userId: number }
  | { t: 'snapshot'; session: SessionSnapshot }
  | { t: 'error'; message: string }
  | { t: 'pong' }
  | { t: 'presence'; online: number };
