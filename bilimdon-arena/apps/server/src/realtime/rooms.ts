import { eq } from 'drizzle-orm';
import type { WebSocket } from 'ws';
import type { PlayerInfo, ServerMsg, SessionSnapshot, GameEndReason } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { REALTIME_GAMES } from './games';
import { getSession, getSessionPlayers } from '../modules/sessions';
import { finishRealtimeSession } from '../modules/gameResults';
import type { GameOutcome } from './types';

interface Conn {
  ws: WebSocket;
  userId: number;
  name: string;
}

export interface MatchStartedInfo {
  sessionId: string;
  gameSlug: string;
  chatId: number | null;
  chatMessageId: number | null;
  players: PlayerInfo[];
}

interface Room {
  id: string;
  code: string | null;
  gameSlug: string;
  chatId: number | null;
  chatMessageId: number | null;
  status: 'waiting' | 'active' | 'finished' | 'cancelled';
  players: PlayerInfo[];
  state: any;
  startedAt: number | null;
  drawOfferBy: number | null;
  conns: Set<Conn>;
  result: { winnerUserId: number | null; reason: string } | null;
  moves: number;
  queue: Promise<unknown>;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private codeToSession = new Map<string, string>();
  private sessionToCode = new Map<string, string>();
  private online = new Map<number, number>();

  onMatchStarted: (info: MatchStartedInfo) => Promise<void> = async () => {};
  onPlayerJoined: (info: { sessionId: string; gameSlug: string; userId: number }) => Promise<void> = async () => {};

  onlineCount() {
    return this.online.size;
  }

  onlineUserIds() {
    return [...this.online.keys()];
  }

  connected(userId: number) {
    this.online.set(userId, (this.online.get(userId) ?? 0) + 1);
  }

  disconnected(conn: Conn) {
    const n = (this.online.get(conn.userId) ?? 1) - 1;
    if (n <= 0) this.online.delete(conn.userId);
    else this.online.set(conn.userId, n);

    for (const r of this.rooms.values()) {
      if (r.conns.delete(conn)) this.broadcast(r);
    }
  }

  private generateCode(): string {
    for (let i = 0; i < 20; i++) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      if (!this.codeToSession.has(code)) return code;
    }
    return `${Date.now()}`.slice(-6);
  }

  private releaseCode(room: Room) {
    if (room.code) {
      this.codeToSession.delete(room.code);
      this.sessionToCode.delete(room.id);
      room.code = null;
    }
  }

  async createCodeRoom(conn: Conn, gameSlug: string): Promise<{ sessionId: string; code: string }> {
    const rt = REALTIME_GAMES[gameSlug];
    if (!rt) {
      throw new Error("Noma'lum o'yin turi");
    }

    const sessionId = `pin_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const code = this.generateCode();

    const room: Room = {
      id: sessionId,
      code,
      gameSlug,
      chatId: null,
      chatMessageId: null,
      status: 'waiting',
      players: [{ userId: conn.userId, seat: 0, name: conn.name }],
      state: rt.createInitialState ? rt.createInitialState() : null,
      startedAt: null,
      drawOfferBy: null,
      conns: new Set([conn]),
      result: null,
      moves: 0,
      queue: Promise.resolve(),
    };

    this.rooms.set(sessionId, room);
    this.codeToSession.set(code, sessionId);
    this.sessionToCode.set(sessionId, code);

    this.broadcast(room);

    // Kod 10 daqiqa ichida ishlatilmasa avtomatik tozalanadi
    setTimeout(() => {
      const cur = this.rooms.get(sessionId);
      if (cur && cur.status === 'waiting' && cur.players.length < 2) {
        this.releaseCode(cur);
        if (!cur.conns.size) this.rooms.delete(sessionId);
      }
    }, 10 * 60 * 1000);

    return { sessionId, code };
  }

  async joinByCode(conn: Conn, rawCode: string) {
    const code = rawCode.replace(/\D/g, '').trim();
    if (code.length !== 6) {
      throw new Error("6 xonali kodni to'g'ri kiriting");
    }

    const sessionId = this.codeToSession.get(code);
    if (!sessionId) {
      throw new Error("Kod topilmadi yoki muddati tugagan");
    }

    return this.join(conn, sessionId, false);
  }

  private async load(id: string): Promise<Room | null> {
    const cached = this.rooms.get(id);
    if (cached) return cached;

    const s = await getSession(id);
    if (!s) {
      console.warn('[rooms] session not found in DB:', id);
      return null;
    }

    const game = REALTIME_GAMES[s.gameSlug];
    if (!game) {
      console.warn('[rooms] unknown gameSlug in REALTIME_GAMES:', s.gameSlug, 'session:', id);
      return null;
    }

    const players = (await getSessionPlayers(id)).map((p) => ({
      userId: p.userId,
      seat: p.seat,
      name: p.name,
    }));

    const room: Room = {
      id,
      code: this.sessionToCode.get(id) ?? null,
      gameSlug: s.gameSlug,
      chatId: s.chatId,
      chatMessageId: s.chatMessageId,
      status: s.status as Room['status'],
      players,
      state: s.state,
      startedAt: s.startedAt?.getTime() ?? null,
      drawOfferBy: null,
      conns: new Set(),
      result: s.status === 'finished'
        ? { winnerUserId: s.winnerUserId, reason: s.endReason ?? 'normal' }
        : null,
      queue: Promise.resolve(),
      moves: s.status === 'active' ? 99 : 0,
    };

    this.rooms.set(id, room);
    return room;
  }

  private run<T>(room: Room, fn: () => Promise<T>): Promise<T> {
    const p = room.queue.then(fn, fn);
    room.queue = p.catch(() => {});
    return p;
  }

  snapshot(room: Room): SessionSnapshot & { roomCode?: string | null } {
    const rt = REALTIME_GAMES[room.gameSlug]!;
    const now = Date.now();
    const pub = room.state ? rt.publicState(room.state, now) : null;
    return {
      id: room.id,
      gameSlug: room.gameSlug,
      status: room.status,
      chatId: room.chatId,
      players: room.players,
      spectators: [...room.conns].filter((c) => !room.players.some((p) => p.userId === c.userId)).length,
      state: pub && typeof pub === 'object'
        ? ({ ...(pub as object), drawOfferBy: room.drawOfferBy } as never)
        : (pub as never),
      result: room.result,
      serverTime: now,
      roomCode: room.code,
    };
  }

  private broadcast(room: Room) {
    const msg = JSON.stringify({ t: 'snapshot', session: this.snapshot(room) } satisfies ServerMsg);
    for (const c of room.conns) {
      if (c.ws.readyState === 1) {
        try {
          c.ws.send(msg);
        } catch (e) {
          console.error('[rooms] ws send failed:', e);
        }
      }
    }
  }

  async join(conn: Conn, sessionId: string, asSpectator = false) {
    const room = await this.load(sessionId);
    if (!room) throw new Error("Sessiya topilmadi yoki o'yin turi qo'llab-quvvatlanmaydi");

    return this.run(room, async () => {
      room.conns.add(conn);
      const rt = REALTIME_GAMES[room.gameSlug]!;
      const isPlayer = room.players.some((p) => p.userId === conn.userId);

      if (!isPlayer && !asSpectator && room.status === 'waiting' && room.players.length < rt.seats) {
        const seat = room.players.length;
        room.players.push({ userId: conn.userId, seat, name: conn.name });

        if (!room.id.startsWith('pin_')) {
          await db
            .insert(schema.sessionPlayers)
            .values({ sessionId: room.id, userId: conn.userId, seat })
            .onConflictDoNothing();
        }

        if (room.players.length < rt.seats) {
          void this.onPlayerJoined({ sessionId: room.id, gameSlug: room.gameSlug, userId: conn.userId })
            .catch((e) => console.error('[rooms] onPlayerJoined', e));
        }

        if (room.players.length === rt.seats) {
          const now = Date.now();
          room.status = 'active';
          room.startedAt = now;
          room.state = rt.start ? rt.start(room.state, now) : room.state;
          this.releaseCode(room);

          if (!room.id.startsWith('pin_')) {
            await db
              .update(schema.gameSessions)
              .set({ status: 'active', startedAt: new Date(now), state: room.state })
              .where(eq(schema.gameSessions.id, room.id));
          }

          const info = {
            sessionId: room.id,
            gameSlug: room.gameSlug,
            chatId: room.chatId,
            chatMessageId: room.chatMessageId,
            players: [...room.players],
          };
          void this.onMatchStarted(info).catch((e) => console.error('[rooms] onMatchStarted', e));
        }
      }

      this.broadcast(room);
    });
  }

  private seatOf(room: Room, userId: number) {
    const p = room.players.find((x) => x.userId === userId);
    if (!p) throw new Error("Siz bu o'yinda ishtirokchi emassiz (kuzatuvchi rejimi)");
    return p.seat;
  }

  async move(userId: number, sessionId: string, move: unknown) {
    const room = await this.load(sessionId);
    if (!room) throw new Error('Sessiya topilmadi');

    return this.run(room, async () => {
      if (room.status !== 'active') throw new Error("O'yin faol emas");
      const rt = REALTIME_GAMES[room.gameSlug]!;
      const seat = this.seatOf(room, userId);
      const now = Date.now();

      const to = rt.checkTimeout?.(room.state, now);
      if (to) return this.finish(room, to);

      room.state = rt.applyMove(room.state, seat, move, now);
      room.moves++;
      room.drawOfferBy = null;

      if (!room.id.startsWith('pin_')) {
        await db
          .update(schema.gameSessions)
          .set({ state: room.state })
          .where(eq(schema.gameSessions.id, room.id));
      }

      const out = rt.outcome(room.state);
      if (out) return this.finish(room, out);

      this.broadcast(room);
    });
  }

  async resign(userId: number, sessionId: string) {
    const room = await this.load(sessionId);
    if (!room) throw new Error('Sessiya topilmadi');

    return this.run(room, async () => {
      if (room.status !== 'active') throw new Error("O'yin faol emas");
      const seat = this.seatOf(room, userId);
      await this.finish(room, {
        winnerSeat: room.players.length === 2 ? 1 - seat : null,
        reason: 'resign',
      });
    });
  }

  async offerDraw(userId: number, sessionId: string, accept: boolean) {
    const room = await this.load(sessionId);
    if (!room) throw new Error('Sessiya topilmadi');

    return this.run(room, async () => {
      if (room.status !== 'active') throw new Error("O'yin faol emas");
      this.seatOf(room, userId);

      if (accept) {
        if (!room.drawOfferBy || room.drawOfferBy === userId) {
          throw new Error("Durang taklifi yo'q");
        }
        return this.finish(room, { winnerSeat: null, reason: 'draw_agreed' as GameEndReason });
      }

      room.drawOfferBy = userId;
      this.broadcast(room);
    });
  }

  private async finish(room: Room, out: GameOutcome) {
    const rt = REALTIME_GAMES[room.gameSlug]!;
    room.state = rt.onFinish ? rt.onFinish(room.state, out) : room.state;
    room.status = 'finished';
    const winner = room.players.find((p) => p.seat === out.winnerSeat);
    room.result = { winnerUserId: winner?.userId ?? null, reason: out.reason };
    this.releaseCode(room);

    if (!room.id.startsWith('pin_')) {
      try {
        await finishRealtimeSession({
          sessionId: room.id,
          gameSlug: room.gameSlug,
          chatId: room.chatId,
          chatMessageId: room.chatMessageId,
          players: room.players,
          winnerSeat: out.winnerSeat,
          reason: out.reason,
          startedAt: room.startedAt ?? Date.now(),
          finalState: room.state,
          moves: room.moves,
        });
      } catch (e) {
        console.error('[rooms] finishRealtimeSession failed:', e);
      }
    }

    this.broadcast(room);

    setTimeout(() => {
      if (!room.conns.size) this.rooms.delete(room.id);
    }, 60_000);
  }

  async tick() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status !== 'active') continue;
      const to = REALTIME_GAMES[room.gameSlug]?.checkTimeout?.(room.state, now);
      if (to) {
        await this.run(room, () => (room.status === 'active' ? this.finish(room, to) : Promise.resolve()));
      }
    }
  }
}

export const rooms = new RoomManager();
