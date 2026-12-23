import type { FastifyInstance } from 'fastify';
import type { ClientMsg, ServerMsg } from '@bilimdon/shared';
import { authenticate } from '../api/auth';
import { rooms } from './rooms';

type ExtendedClientMsg =
  | ClientMsg
  | { t: 'create_room'; gameSlug: string }
  | { t: 'join_by_code'; code: string };

export async function registerWs(app: FastifyInstance) {
  app.get('/ws', { websocket: true }, async (socket, req) => {
    const send = (m: ServerMsg | Record<string, unknown>) => {
      if (socket.readyState === 1) {
        socket.send(JSON.stringify(m));
      }
    };

    const initData = (req.query as { initData?: string }).initData ?? '';
    let auth;
    try {
      auth = await authenticate(initData);
    } catch (e) {
      console.warn('[ws] auth failed:', e);
      send({ t: 'error', message: 'Avtorizatsiya xatosi' });
      socket.close(4401, 'unauthorized');
      return;
    }

    const conn = {
      ws: socket,
      userId: auth.user.id,
      name: auth.user.firstName || "O'yinchi",
    };

    rooms.connected(conn.userId);
    send({ t: 'hello', userId: conn.userId });

    let bucket = 20;
    const refill = setInterval(() => {
      bucket = Math.min(20, bucket + 10);
    }, 1000);

    const cleanup = () => {
      clearInterval(refill);
      rooms.disconnected(conn);
    };

    socket.on('close', cleanup);
    socket.on('error', (err: unknown) => {
      console.error('[ws] socket error:', err);
      cleanup();
    });

    socket.on('message', async (raw: Buffer) => {
      if (--bucket < 0) {
        return send({ t: 'error', message: "Juda ko'p so'rov" });
      }

      let msg: ExtendedClientMsg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send({ t: 'error', message: 'JSON xato' });
      }

      try {
        switch (msg.t) {
          case 'ping':
            return send({ t: 'pong' });
          case 'create_room': {
            const created = await rooms.createCodeRoom(conn, msg.gameSlug);
            return send({ t: 'room_created', ...created });
          }
          case 'join_by_code':
            await rooms.joinByCode(conn, msg.code);
            return;
          case 'join':
            await rooms.join(conn, msg.sessionId, msg.asSpectator);
            return;
          case 'move':
            await rooms.move(conn.userId, msg.sessionId, msg.move);
            return;
          case 'resign':
            await rooms.resign(conn.userId, msg.sessionId);
            return;
          case 'draw_offer':
            await rooms.offerDraw(conn.userId, msg.sessionId, false);
            return;
          case 'draw_accept':
            await rooms.offerDraw(conn.userId, msg.sessionId, true);
            return;
          default:
            return send({ t: 'error', message: "Noma'lum buyruq" });
        }
      } catch (e: any) {
        console.error('[ws] handler error:', msg.t, e);
        send({ t: 'error', message: e?.message || 'Xatolik yuz berdi' });
      }
    });
  });
}
