import { useEffect, useRef, useState } from 'react';
import type { GameDef } from '@bilimdon/shared';
import { api, wsUrl } from '../lib/api';
import { haptic, openLink } from '../lib/telegram';
import type { Overlay } from '../App';

type Filter = 'all' | 'fav' | 'quiz' | 'board' | 'group';

const CATS: Record<GameDef['category'], string> = {
  intellect: 'Intellektual',
  board: '2 kishilik duel',
  arcade: 'Arkada',
};

const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';

export function Games({ favorites, open }: { favorites: string[]; open: (o: Overlay) => void }) {
  const [games, setGames] = useState<GameDef[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [favs, setFavs] = useState(favorites);
  const [hint, setHint] = useState<GameDef | null>(null);

  const pinWsRef = useRef<WebSocket | null>(null);
  const pinQueueRef = useRef<string[]>([]);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinGameSlug, setPinGameSlug] = useState('chess');
  const [pinCode, setPinCode] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinStatus, setPinStatus] = useState<'idle' | 'connecting' | 'waiting' | 'active' | 'error'>('idle');
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    api<GameDef[]>('/api/games')
      .then(setGames)
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      pinWsRef.current?.close();
      pinWsRef.current = null;
    };
  }, []);

  const toggleFav = async (slug: string) => {
    haptic.tap();
    const r = await api<{ favoriteGames: string[] }>(`/api/games/${slug}/favorite`, { method: 'POST' }).catch(() => null);
    if (r) setFavs(r.favoriteGames);
  };

  const openPinSocket = (onReady?: (ws: WebSocket) => void) => {
    setPinStatus('connecting');
    setPinError(null);

    const existing = pinWsRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      if (existing.readyState === WebSocket.OPEN && onReady) onReady(existing);
      return existing;
    }

    const ws = new WebSocket(wsUrl());
    pinWsRef.current = ws;

    ws.onopen = () => {
      while (pinQueueRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(pinQueueRef.current.shift()!);
      }
      onReady?.(ws);
    };

    ws.onmessage = (ev) => {
      let msg: any;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.t === 'room_created') {
        setPinCode(msg.code ?? null);
        setPinStatus('waiting');
        setPinError(null);
      } else if (msg.t === 'snapshot') {
        const s = msg.session;
        if (s?.roomCode) setPinCode(s.roomCode);
        if (s?.status === 'active') {
          setPinStatus('active');
          setPinOpen(false);
          if (s?.id) {
            open({ kind: 'duel', gameSlug: s.gameSlug || pinGameSlug, sessionId: s.id } as Overlay);
          }
        } else if (s?.status === 'waiting') {
          setPinStatus('waiting');
        }
        setPinError(null);
      } else if (msg.t === 'error') {
        setPinError(msg.message || 'Xatolik yuz berdi');
        setPinStatus('error');
      }
    };

    ws.onclose = (ev) => {
      if (ev.code === 4401) {
        setPinError('Avtorizatsiya xatosi (initData)');
        setPinStatus('error');
      }
    };

    return ws;
  };

  const sendPinMsg = (payload: Record<string, unknown>) => {
    const raw = JSON.stringify(payload);
    const ws = pinWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    } else {
      pinQueueRef.current.push(raw);
    }
  };

  const handleCreatePinRoom = (slug = pinGameSlug) => {
    haptic.tap();
    setPinCode(null);
    openPinSocket((ws) => {
      ws.send(JSON.stringify({ t: 'create_room', gameSlug: slug }));
    });
    sendPinMsg({ t: 'create_room', gameSlug: slug });
  };

  const handleJoinByPin = () => {
    const clean = pinInput.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setPinError("6 xonali kodni to'liq kiriting");
      setPinStatus('error');
      return;
    }
    haptic.tap();
    openPinSocket((ws) => {
      ws.send(JSON.stringify({ t: 'join_by_code', code: clean }));
    });
    sendPinMsg({ t: 'join_by_code', code: clean });
  };

  const play = (g: GameDef) => {
    if (g.slug === 'soz') return open({ kind: 'daily' });
    if (g.slug === 'bolta') return open({ kind: 'bolta' });
    if (g.surface === 'miniapp') {
      if (g.category === 'board') {
        setPinGameSlug(g.slug);
        setPinCode(null);
        setPinError(null);
        setPinStatus('idle');
        setPinOpen(true);
        return;
      }
      return open({ kind: 'duel', gameSlug: g.slug });
    }
    setHint(g);
  };

  const list = games.filter((g) =>
    filter === 'all'
      ? true
      : filter === 'fav'
        ? favs.includes(g.slug)
        : filter === 'quiz'
          ? g.isQuiz
          : filter === 'board'
            ? g.category === 'board'
            : g.surface !== 'miniapp',
  );

  return (
    <div className="screen">
      <h1 className="page-title">O'yinlar</h1>
      <div className="chips" role="tablist">
        {(
          [
            ['all', 'Barchasi'],
            ['fav', 'Sevimli'],
            ['quiz', 'Quizlar'],
            ['board', 'Duellar'],
            ['group', 'Guruhda'],
          ] as const
        ).map(([id, l]) => (
          <button
            key={id}
            role="tab"
            aria-selected={filter === id}
            className={filter === id ? 'chip on' : 'chip'}
            onClick={() => setFilter(id)}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="ggrid">
        {list.map((g) => (
          <div key={g.slug} className={`gcard ${g.status}`}>
            <button className="play" onClick={() => play(g)} aria-label={`${g.title}: ${g.description}`}>
              <span className="icon" aria-hidden>
                {g.emoji}
              </span>
              <span className="gtitle">{g.title}</span>
              <span className="muted">{CATS[g.category]}</span>
              <span className="where">
                {g.slug === 'bolta' || g.slug === 'soz'
                  ? '▶ Shu yerda'
                  : g.surface === 'chat'
                    ? `👥 /${g.commands[0]}`
                    : '⚔️ Duel'}
              </span>
            </button>
            <button
              className={favs.includes(g.slug) ? 'star on' : 'star'}
              aria-label={favs.includes(g.slug) ? 'Sevimlilardan olish' : "Sevimlilarga qo'shish"}
              onClick={() => toggleFav(g.slug)}
            >
              ★
            </button>
          </div>
        ))}
      </div>

      {!list.length && (
        <p className="empty">
          {filter === 'fav' ? "Sevimli o'yin yo'q. Kartadagi ★ ni bosing." : "Bu bo'limda o'yin yo'q."}
        </p>
      )}

      {hint && (
        <div className="sheet" role="dialog" aria-label={hint.title} onClick={() => setHint(null)}>
          <div className="sheet-body" onClick={(e) => e.stopPropagation()}>
            <h2>
              {hint.emoji} {hint.title}
            </h2>
            <p>{hint.description}</p>
            <ol className="steps">
              <li>Botni guruhga qo'shing.</li>
              <li>
                Guruhda <b>/{hint.commands[0]}</b> deb yozing.
              </li>
              {hint.slug === 'soztop' ? (
                <>
                  <li>Boshlovchi «👁 So'zni ko'rish» ni bosadi va so'zni aytmasdan tushuntiradi.</li>
                  <li>Qolganlar javobni chatga yozadi. Topgan keyingi boshlovchi bo'ladi.</li>
                </>
              ) : hint.slug === 'zanjir' ? (
                <>
                  <li>«➕ Qo'shilaman» ni bosing, keyin navbatingizda oxirgi harfga so'z yozing.</li>
                  <li>Vaqtida javob bermagan chiqib ketadi, oxirgi qolgan g'olib.</li>
                </>
              ) : (
                <>
                  <li>Savol ostidagi 4 variantdan birini bosing — vaqt tugagach kim topgani ko'rinadi.</li>
                  <li>10 raunddan keyin 🥇🥈🥉 e'lon qilinadi, ballar reytingga qo'shiladi.</li>
                </>
              )}
            </ol>
            <button className="btn primary wide" onClick={() => openLink(`https://t.me/${BOT}?startgroup=play`)}>
              Botni guruhga qo'shish
            </button>
            <button className="btn ghost wide" onClick={() => setHint(null)}>
              Yopish
            </button>
          </div>
        </div>
      )}

      {pinOpen && (
        <div className="sheet" role="dialog" aria-label="6 xonali kod bilan duel" onClick={() => setPinOpen(false)}>
          <div className="sheet-body" onClick={(e) => e.stopPropagation()}>
            <h2>6 xonali kod bilan duel</h2>
            <p className="muted">
              O&apos;yin: <b>{pinGameSlug}</b> · Holat:{' '}
              {pinStatus === 'connecting'
                ? 'Ulanmoqda...'
                : pinStatus === 'waiting'
                  ? 'Raqib kutilmoqda'
                  : pinStatus === 'active'
                    ? 'Boshlandi'
                    : 'Tayyor'}
            </p>
            <button className="btn primary wide" onClick={() => handleCreatePinRoom(pinGameSlug)}>
              Yangi duel (kod yaratish)
            </button>
            {pinCode && (
              <div className="sheet" style={{ position: 'static', background: 'transparent', padding: '10px 0' }}>
                Kod: <b style={{ letterSpacing: 4, fontSize: 20 }}>{pinCode}</b>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="6 xonali kod"
              />
              <button className="btn" onClick={handleJoinByPin}>
                Kirish
              </button>
            </div>
            {pinError && <p className="empty">{pinError}</p>}
            <button className="btn ghost wide" onClick={() => setPinOpen(false)}>
              Yopish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
