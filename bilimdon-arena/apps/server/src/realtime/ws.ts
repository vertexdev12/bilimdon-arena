import type { FastifyInstance } from 'fastify';
import type { ClientMsg, ServerMsg } from '@bilimdon/shared';
import { authenticate } from '../api/auth';
import { rooms } from './rooms';

/**
 * WebSocket: wss://api/ws?initData=<Telegram initData>
 * Ulanishda initData HMAC tekshiriladi; keyin barcha xabarlar shu foydalanuvchi nomidan.
 */
export async function registerWs(app: FastifyInstance) {
  app.get('/ws', { websocket: true }, (socket, req) => {
    const send = (m: ServerMsg) => socket.readyState === 1 && socket.send(JSON.stringify(m));
    const initData = (req.query as { initData?: string }).initData ?? '';
    // Tinglovchilar DARHOL ulanadi: avtorizatsiya (bazaga so'rov) davomida kelgan xabarlar navbatda kutadi.
    // Aks holda mijoz ulanishi bilan yuborgan "join" yo'qolib, o'yin "Ulanmoqda…" da qotib qolardi.
    const pending: Buffer[] = [];
    let conn: { ws: typeof socket; userId: number; name: string } | null = null;
    let closed = false;
    let bucket = 20; // oddiy rate-limit: soniyasiga ~10 xabar
    const refill = setInterval(() => { bucket = Math.min(20, bucket + 10); }, 1000);

    const handle = async (raw: Buffer) => {
      if (!conn) return;
      if (--bucket < 0) return send({ t: 'error', message: 'Juda ko\'p so\'rov' });
      let msg: ClientMsg;
      try { msg = JSON.parse(raw.toString()); } catch { return send({ t: 'error', message: 'JSON xato' }); }
      try {
        switch (msg.t) {
          case 'ping': return send({ t: 'pong' });
          case 'join': return await rooms.join(conn, msg.sessionId, msg.asSpectator);
          case 'move': return await rooms.move(conn.userId, msg.sessionId, msg.move);
          case 'resign': return await rooms.resign(conn.userId, msg.sessionId);
          case 'offer_draw': return await rooms.offerDraw(conn.userId, msg.sessionId, false);
          case 'accept_draw': return await rooms.offerDraw(conn.userId, msg.sessionId, true);
          default: return send({ t: 'error', message: 'Noma\'lum xabar' });
        }
      } catch (e) {
        send({ t: 'error', message: (e as Error).message });
      }
    };

    socket.on('message', (raw: Buffer) => {
      if (conn) void handle(raw);
      else if (pending.length < 20) pending.push(raw);
    });
    socket.on('close', () => {
      closed = true;
      clearInterval(refill);
      if (conn) rooms.disconnected(conn);
    });

    void authenticate(initData).then(async (auth) => {
      if (closed) return;
      conn = { ws: socket, userId: auth.user.id, name: auth.user.firstName || 'O\'yinchi' };
      rooms.connected(conn.userId);
      send({ t: 'hello', userId: conn.userId });
      for (const raw of pending.splice(0)) await handle(raw);
    }, () => {
      send({ t: 'error', message: 'Avtorizatsiya xatosi' });
      socket.close(4401, 'unauthorized');
    });
  });
}
