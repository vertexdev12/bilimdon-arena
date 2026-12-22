import { TournamentList } from './Tournaments';
import { useEffect, useState } from 'react';
import { getGame } from '@bilimdon/shared';
import { api, type Me, type Quest, type LbRow } from '../lib/api';
import { Emblem } from '../components/Emblem';
import type { Overlay } from '../App';

interface Live { online: number; sessions: { id: string; gameSlug: string; status: string }[] }
interface Refs { invited: number; qualified: number; pending: { games: number; seconds: number }[] }

export function Home({ me, open, goTab }: { me: Me; open: (o: Overlay) => void; goTab: (t: 'groups') => void }) {
  const [quests, setQuests] = useState<Quest[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [league, setLeague] = useState<LbRow[]>([]);
  const [refs, setRefs] = useState<Refs | null>(null);
  useEffect(() => {
    api<{ quests: Quest[] }>('/api/quests').then((r) => setQuests(r.quests)).catch(() => {});
    api<Live>('/api/sessions/live').then(setLive).catch(() => {});
    api<{ rows: LbRow[] }>('/api/leaderboard?scope=group_league').then((r) => setLeague(r.rows.slice(0, 3))).catch(() => {});
    api<Refs>('/api/referrals').then(setRefs).catch(() => {});
  }, []);
  const u = me.user;
  const nextLevelXp = (u.level) ** 2 * 100;

  return (
    <div className="screen">
      <header className="profile">
        <Emblem level={u.level} frame={u.frame} size={72} />
        <div className="profile-main">
          <h1>{u.firstName}{u.isPremium && <span className="vip" title="Premium">Bilimdon</span>}</h1>
          <div className="xpbar" aria-label={`Tajriba ${u.xp} / ${nextLevelXp}`}><i style={{ width: `${Math.min(100, (u.xp / nextLevelXp) * 100)}%` }} /></div>
          <p className="muted">{u.streakDays} kunlik seriya, shaxmat reytingi {u.ratingChess}</p>
        </div>
        <div className="coins" aria-label="Tangalar"><b>{u.coins}</b><small>tanga</small></div>
      </header>
      {u.isAdmin && <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => open({ kind: 'admin' })}>⚙️ Admin panel</button>}

      <button className="daily" onClick={() => open({ kind: 'daily' })}>
        <div>
          <h2>Bugungi so'z</h2>
          <p>5 harfli o'zbekcha so'zni 6 urinishda toping. Hamma uchun bir xil.</p>
        </div>
        <div className="daily-tiles" aria-hidden>{['B', 'I', 'L', 'I', 'M'].map((l, i) => <span key={i} className={i === 1 ? 'c' : i === 3 ? 'p' : ''}>{l}</span>)}</div>
      </button>

      <TournamentList open={open} />

      <button className="home-arcade" onClick={() => open({ kind: 'bolta' })}>
        <span className="emoji" aria-hidden>🪓</span>
        <div className="grow">
          <h2>Bolta</h2>
          <p>Chinorni kesing, shoxlar va chaqmoqdan qoching. Rekordingiz reytingga yoziladi.</p>
        </div>
      </button>

      <section>
        <h3>Tezkor duel</h3>
        <div className="duel-row">
          <button className="btn primary" onClick={() => open({ kind: 'duel', gameSlug: 'shaxmat' })}>♟️ Shaxmat</button>
          <button className="btn primary" onClick={() => open({ kind: 'duel', gameSlug: 'xo' })}>❌ X-O</button>
        </div>
      </section>

      {!!quests.length && (
        <section>
          <h3>Kunlik vazifalar</h3>
          <ul className="list">
            {quests.map((q) => (
              <li key={q.id} className="row">
                <div className="grow"><div>{q.title}</div><div className="progress"><i style={{ width: `${(q.progress / q.goal) * 100}%` }} /></div></div>
                <span className="reward">+{q.reward}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Jonli o'yinlar <small className="muted">{live?.online ?? me.onlineNow} kishi onlayn</small></h3>
        {live?.sessions.length ? (
          <ul className="list">
            {live.sessions.map((s) => { const g = getGame(s.gameSlug); return (
              <li key={s.id} className="row">
                <span className="emoji">{g?.emoji}</span>
                <div className="grow">{g?.title}<div className="muted">{s.status === 'waiting' ? 'Raqib kutilmoqda' : 'Davom etmoqda'}</div></div>
                <button className="btn small" onClick={() => open({ kind: 'session', sessionId: s.id, gameSlug: s.gameSlug, spectate: s.status !== 'waiting' })}>
                  {s.status === 'waiting' ? "Qo'shilish" : 'Kuzatish'}
                </button>
              </li>); })}
          </ul>
        ) : <p className="empty">Hozir jonli o'yin yo'q. Tezkor duelni boshlang — do'stlaringiz kuzatishi mumkin.</p>}
      </section>

      <section className="leagues">
        <button className="league" onClick={() => goTab('groups')}>
          <h3>Guruhlar ligasi</h3>
          {league.length ? league.map((r) => <div key={r.id} className="lrow"><span>{r.rank}. {r.name}</span><b>{r.score}</b></div>)
            : <p className="muted">Bu hafta hali bo'sh</p>}
        </button>
        <div className="league">
          <h3>Do'stlar ligasi</h3>
          <p className="muted">{refs ? `${refs.qualified} / 5 do'st faollashgan` : '—'}</p>
          <p className="fine">Bonus do'stingiz 3 ta o'yinni oxirigacha o'ynab, jami 3 daqiqa o'ynaganidan keyin beriladi.</p>
          <button className="btn small" onClick={() => navigator.clipboard?.writeText(me.referralLink)}>Havolani nusxalash</button>
        </div>
      </section>
    </div>
  );
}
