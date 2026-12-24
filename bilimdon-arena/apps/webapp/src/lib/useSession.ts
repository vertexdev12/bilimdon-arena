import { useEffect, useRef, useState } from 'react';
import type { ClientMsg, ServerMsg, SessionSnapshot } from '@bilimdon/shared';
import { wsUrl } from './api';
import { haptic } from './telegram';

/** Real-time sessiyaga ulanish (qayta ulanish bilan). Holat faqat serverdan keladi. */
export function useSession(sessionId: string | null, asSpectator = false) {
  const [snap, setSnap] = useState<SessionSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<number | null>(null);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let closed = false;
    let retry = 0;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      const s = new WebSocket(wsUrl());
      ws.current = s;
      let gotSnap = false;
      // ulanish ochildi-yu, o'yin holati kelmadi (tarmoq/server muammosi) — qotib qolmasdan qayta ulanamiz
      clearTimeout(watchdog);
      watchdog = setTimeout(() => { if (!gotSnap && !closed) s.close(); }, 8000);
      s.onopen = () => { retry = 0; s.send(JSON.stringify({ t: 'join', sessionId, asSpectator } satisfies ClientMsg)); };
      s.onmessage = (e) => {
        const m = JSON.parse(e.data) as ServerMsg;
        if (m.t === 'hello') setMe(m.userId);
        if (m.t === 'snapshot') { gotSnap = true; clearTimeout(watchdog); setSnap(m.session); setError(null); }
        if (m.t === 'error') { setError(m.message); haptic.error(); }
      };
      s.onclose = () => { clearTimeout(watchdog); if (!closed) setTimeout(connect, Math.min(5000, 500 * 2 ** retry++)); };
    };
    connect();
    const ping = setInterval(() => ws.current?.readyState === 1 && ws.current.send('{"t":"ping"}'), 25_000);
    return () => { closed = true; clearTimeout(watchdog); clearInterval(ping); ws.current?.close(); };
  }, [sessionId, asSpectator]);

  const send = (m: ClientMsg) => ws.current?.readyState === 1 && ws.current.send(JSON.stringify(m));
  return { snap, error, me, send };
}
