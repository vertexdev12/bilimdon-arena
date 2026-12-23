import { useEffect, useState } from 'react';
import { getGame, parseStartParam } from '@bilimdon/shared';
import { api, isDemo, type Me } from './lib/api';
import { startParam, tg } from './lib/telegram';
import { BottomNav, type Tab } from './components/BottomNav';
import { SubscriptionGate } from './components/SubscriptionGate';
import { Home } from './screens/Home';
import { Games } from './screens/Games';
import { Groups } from './screens/Groups';
import { Leaderboard } from './screens/Leaderboard';
import { Shop } from './screens/Shop';
import { DailyWord } from './games/DailyWord';
import { Duel, OnlineGame } from './games/GameView';
import { BoltaGame } from './games/BoltaGame';
import { Admin } from './screens/Admin';
import { TournamentView } from './screens/Tournaments';
import { setSkins } from './lib/skins';
import { MyGroup } from './screens/MyGroup';
import { History } from './screens/History';

export type Overlay =
  | { kind: 'daily' }
  | { kind: 'bolta' }
  | { kind: 'admin' }
  | { kind: 'mygroup' }
  | { kind: 'history' }
  | { kind: 'tournament'; id: number }
  | { kind: 'duel'; gameSlug: string; n?: number }
  | { kind: 'session'; sessionId: string; gameSlug: string; spectate?: boolean };

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { setSkins(me?.user.skins); }, [me?.user.skins]);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [gatePassed, setGatePassed] = useState(false);

  useEffect(() => {
    api<Me>('/api/me').then(async (m) => {
      setMe(m);
      // start_param: guruhdagi "O'yinni ochish" tugmasi -> shu sessiyaga ulanish
      const sp = parseStartParam(startParam);
      if (sp.kind === 'daily') setOverlay({ kind: 'daily' });
      if (sp.kind === 'game' && sp.slug === 'bolta') setOverlay({ kind: 'bolta' });
      if (sp.kind === 'tournament') setOverlay({ kind: 'tournament', id: sp.id });
      if (sp.kind === 'session') {
        const s = await api<{ gameSlug: string; status: string }>(`/api/sessions/${sp.sessionId}`).catch(() => null);
        if (s) setOverlay({ kind: 'session', sessionId: sp.sessionId, gameSlug: s.gameSlug, spectate: s.status === 'active' });
      }
    }).catch((e) => setErr(e.message));
  }, []);

  // Telegram "Orqaga" tugmasi
  useEffect(() => {
    if (!tg) return;
    const back = () => setOverlay(null);
    if (overlay) { tg.BackButton.show(); tg.BackButton.onClick(back); } else tg.BackButton.hide();
    return () => tg?.BackButton.offClick(back);
  }, [overlay]);

  if (err) return <div className="center"><p className="error">{err}</p><p className="muted">Mini App'ni bot orqali qayta oching.</p></div>;
  if (!me) return <div className="center"><div className="loader" aria-label="Yuklanmoqda" /></div>;
  if (!me.subscription.ok && !gatePassed) return <SubscriptionGate missing={me.subscription.missing} onPass={() => setGatePassed(true)} />;

  const setCoins = (coins: number) => setMe({ ...me, user: { ...me.user, coins } });
  /** O'yin tugagach: "O'yinlar sahifasi" va "Yangi o'yin" tugmalari */
  const end = (gameSlug: string) => ({
    onGames: () => { setOverlay(null); setTab('games'); },
    onNew: () => setOverlay({ kind: 'duel', gameSlug, n: Date.now() }),
  });

  if (overlay) {
    const title = overlay.kind === 'daily' ? "Bugungi so'z" : overlay.kind === 'bolta' ? 'Bolta' : overlay.kind === 'admin' ? 'Admin panel' : overlay.kind === 'mygroup' ? 'Botni guruhimda ishlatish' : overlay.kind === 'history' ? 'Hisob tarixi' : overlay.kind === 'tournament' ? 'Turnir' : getGame(overlay.gameSlug)?.title;
    return (
      <div className="overlay">
        <header className="overlay-head">
          {!tg && <button className="btn ghost small" onClick={() => setOverlay(null)}>Orqaga</button>}
          <h1>{title}</h1>
        </header>
        {overlay.kind === 'daily' && <DailyWord />}
        {overlay.kind === 'bolta' && <BoltaGame />}
        {overlay.kind === 'admin' && <Admin />}
        {overlay.kind === 'mygroup' && <MyGroup onCoins={setCoins} />}
        {overlay.kind === 'history' && <History />}
        {overlay.kind === 'tournament' && <TournamentView id={overlay.id} open={setOverlay} />}
        {overlay.kind === 'duel' && <Duel key={overlay.n ?? 0} gameSlug={overlay.gameSlug} {...end(overlay.gameSlug)} />}
        {overlay.kind === 'session' && <OnlineGame key={overlay.sessionId} sessionId={overlay.sessionId} gameSlug={overlay.gameSlug} spectate={overlay.spectate} {...end(overlay.gameSlug)} />}
      </div>
    );
  }

  return (
    <div className="app">
      {isDemo && <div className="demo-bar">Demo rejim: ma'lumotlar namunaviy. To'liq versiya Telegram ichida ishlaydi.</div>}
      {tab === 'home' && <Home me={me} open={setOverlay} goTab={setTab} onCoins={setCoins} />}
      {tab === 'games' && <Games favorites={me.user.favoriteGames} open={setOverlay} />}
      {tab === 'groups' && <Groups />}
      {tab === 'rating' && <Leaderboard />}
      {tab === 'shop' && <Shop me={me} onMe={(patch) => setMe({ ...me, user: { ...me.user, ...patch } })} />}
      <BottomNav tab={tab} onChange={setTab} />
    </div>
  );
}
