import { TournamentList } from './Tournaments';
import { useEffect, useState } from 'react';
import { getGame } from '@bilimdon/shared';
import { api, type Me, type Quest, type LbRow } from '../lib/api';
import { Emblem } from '../components/Emblem';
import { Coin } from '../components/Coin';
import { BADGES, SUPPORT_URL } from '@bilimdon/shared';
import { haptic, openLink } from '../lib/telegram';

const DUELS = ['shaxmat', 'shashka', 'billiard', 'xo'];
import type { Overlay } from '../App';

interface Live { online: number; sessions: { id: string; gameSlug: string; status: string }[] }
interface Refs { invited: number; qualified: number; rewardCoins?: number; pending: { games: number; seconds: number }[] }

export function Home({ me, open, goTab, onCoins }: { me: Me; open: (o: Overlay) => void; goTab: (t: 'groups') => void; onCoins: (coins: number) => void }) {
  const [quests, setQuests] = useState<Quest[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [league, setLeague] = useState<LbRow[]>([]);
  const [refs, setRefs] = useState<Refs | null>(null);
  const [copied, setCopied] = useState(false);
  const [qMsg, setQMsg] = useState('');
  const [busy, setBusy] = useState('');
  const claim = async (q: Quest) => {
    setBusy(q.id); setQMsg('');
    try {
      const r = await api<{ coins: number; quests: Quest[] }>('/api/quests/claim', { method: 'POST', body: { id: q.id } });
      setQuests(r.quests); onCoins(r.coins); haptic.success(); setQMsg(`+${q.reward} tanga olindi!`);
    } catch (e) { haptic.error(); setQMsg((e as Error).message); }
    setBusy('');
  };
  useEffect(() => {
    api<{ quests: Quest[] }>('/api/quests').then((r) => setQuests(r.quests)).catch(() => {});
    api<Live>('/api/sessions/live').then(setLive).catch(() => {});
    api<{ rows: LbRow[] }>('/api/leaderboard?scope=group_league').then((r) => setLeague(r.rows.slice(0, 3))).catch(() => {});
    api<Refs>('/api/referrals').then(setRefs).catch(() => {});
  }, []);
  const u = me.user;
  const nextLevelXp = (u.level) ** 2 * 100;
  const waiting = (live?.sessions ?? []).filter((s) => s.status === 'waiting').slice(0, 6);

  return (
    <div className="screen">
      <header className="topbar">
        <Emblem level={u.level} frame={u.frame} size={48} />
        <button className="coin-pill" aria-label={`${u.coins} tanga — tarixni ko'rish`} onClick={() => open({ kind: 'history' })}><Coin size={30} />{u.coins.toLocaleString('uz')} <small>tanga</small></button>
        <div className="xp-stat"><b>{u.xp}</b><small>ball</small></div>
      </header>
      <h1 className="hello">{u.firstName}{u.badge && BADGES[u.badge] && <span className="badge-mark" title="Nishon"> {BADGES[u.badge]}</span>}{u.isPremium && <span className="vip" title="Premium">Bilimdon</span>}</h1>
      <div className="xpbar" aria-label={`Tajriba ${u.xp} / ${nextLevelXp}`}><i style={{ width: `${Math.min(100, (u.xp / nextLevelXp) * 100)}%` }} /></div>
      <p className="muted">{u.level}-daraja · {u.streakDays} kunlik seriya</p>
      {u.isAdmin && <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => open({ kind: 'admin' })}>⚙️ Admin panel</button>}

      <section>
        <h3>Duellar <small className="muted">{live?.online ?? me.onlineNow} kishi onlayn</small></h3>
        <div className="rail">
          {waiting.map((s) => { const g = getGame(s.gameSlug); return (
            <div key={s.id} className="match waiting">
              <span className="big" aria-hidden>{g?.emoji}</span><b>{g?.title}</b><small>Raqib kutilmoqda</small>
              <button className="btn" onClick={() => open({ kind: 'session', sessionId: s.id, gameSlug: s.gameSlug })}>Qo'shilish</button>
            </div>); })}
          {DUELS.map((slug) => { const g = getGame(slug)!; return (
            <div key={slug} className="match">
              <span className="big" aria-hidden>{g.emoji}</span><b>{g.title}</b><small>Do'stni chaqiring</small>
              <button className="btn" onClick={() => open({ kind: 'duel', gameSlug: slug })}>Yangi duel</button>
            </div>); })}
        </div>
      </section>

      <button className="daily" onClick={() => open({ kind: 'daily' })}>
        <div>
          <h2>Bugungi so'z</h2>
          <p>5 harfli o'zbekcha so'zni 6 urinishda toping. Hamma uchun bir xil.</p>
        </div>
        <div className="daily-tiles" aria-hidden>{['B', 'I', 'L', 'I', 'M'].map((l, i) => <span key={i} className={i === 1 ? 'c' : i === 3 ? 'p' : ''}>{l}</span>)}</div>
      </button>

      <TournamentList open={open} />

      <button className="support-card mygroup-card" onClick={() => open({ kind: 'mygroup' })}>
        <span className="big" aria-hidden>🤖</span>
        <span className="grow"><b>Botni o'z guruhingizda ishlating</b><small className="muted">Guruhingizga qo'shing — viktorina, So'z top, zanjir va duellar. To'lov va keyingi to'lov sanasi shu yerda.</small></span>
        <span aria-hidden>›</span>
      </button>

      <button className="home-arcade" onClick={() => open({ kind: 'bolta' })}>
        <span className="emoji" aria-hidden>🪓</span>
        <div className="grow">
          <h2>Bolta</h2>
          <p>Chinorni kesing, shoxlar va chaqmoqdan qoching. Rekordingiz reytingga yoziladi.</p>
        </div>
      </button>


      {!!quests.length && (
        <section>
          <h3>Vazifalar <small className="muted">bajaring va tanga oling</small></h3>
          <ul className="list">
            {quests.map((q) => {
              const done = q.progress >= q.goal;
              return (
                <li key={q.id} className={q.claimed ? 'row quest done' : 'row quest'}>
                  <span className="emoji" aria-hidden>{q.kind === 'channel' ? '📢' : q.id === 'daily_word' ? '🔤' : '🎮'}</span>
                  <div className="grow"><div>{q.title}</div>
                    {q.kind !== 'channel' && <div className="progress"><i style={{ width: `${(q.progress / q.goal) * 100}%` }} /></div>}
                  </div>
                  <span className="reward"><Coin size={16} />+{q.reward}</span>
                  {q.claimed ? <span className="quest-ok" aria-label="Olingan">✓</span>
                    : q.kind === 'channel' ? (
                      <span className="quest-actions">
                        <button className="btn small ghost" onClick={() => q.url && openLink(q.url)}>Obuna</button>
                        <button className="btn small" disabled={busy === q.id} onClick={() => claim(q)}>Tekshirish</button>
                      </span>
                    ) : <button className="btn small" disabled={!done || busy === q.id} onClick={() => claim(q)}>{done ? 'Olish' : `${q.progress}/${q.goal}`}</button>}
                </li>
              );
            })}
          </ul>
          {qMsg && <p className="toast" role="status">{qMsg}</p>}
        </section>
      )}

      <section>
        <h3>Jonli o'yinlar</h3>
        {live?.sessions.some((s) => s.status !== 'waiting') ? (
          <ul className="list">
            {live.sessions.filter((s) => s.status !== 'waiting').map((s) => { const g = getGame(s.gameSlug); return (
              <li key={s.id} className="row">
                <span className="emoji">{g?.emoji}</span>
                <div className="grow">{g?.title}<div className="muted">{s.status === 'waiting' ? 'Raqib kutilmoqda' : 'Davom etmoqda'}</div></div>
                <button className="btn small" onClick={() => open({ kind: 'session', sessionId: s.id, gameSlug: s.gameSlug, spectate: s.status !== 'waiting' })}>
                  {s.status === 'waiting' ? "Qo'shilish" : 'Kuzatish'}
                </button>
              </li>); })}
          </ul>
        ) : <p className="empty">Hozir jonli o'yin yo'q. Duel boshlasangiz, do'stlaringiz kuzatishi mumkin.</p>}
      </section>

      <section className="leagues">
        <button className="league" onClick={() => goTab('groups')}>
          <span className="trophy" aria-hidden>🏆</span>
          <h3>Guruhlar ligasi</h3>
          {league.length ? league.map((r) => <div key={r.id} className="lrow"><span>{r.rank}. {r.name}</span><b>{r.score}</b></div>)
            : <p className="muted">Bu hafta hali bo'sh</p>}
        </button>
        <div className="league">
          <span className="trophy" aria-hidden>🤝</span>
          <h3>Do'stlar ligasi</h3>
          <p className="muted">{refs ? `${refs.qualified} ta do'st faollashgan${refs.pending.length ? `, ${refs.pending.length} ta kutilmoqda` : ''}` : '—'}</p>
          {refs?.pending.slice(0, 3).map((p, i) => (
            <p key={i} className="fine">⏳ Do'st {i + 1}: {Math.min(p.games, 3)}/3 o'yin, {Math.min(Math.floor(p.seconds / 60), 3)}/3 daqiqa</p>
          ))}
          <p className="fine">Har bir do'st uchun +{refs?.rewardCoins ?? 100} tanga; 3 do'stga yana +300 tanga, Sandiq va 1 kun Premium; 5 do'stga +500 tanga va 3 kun Premium. Do'stingiz 3 ta o'yinni oxirigacha o'ynagach beriladi.</p>
          <button className="btn small primary" onClick={() => { haptic.tap(); openLink(`https://t.me/share/url?url=${encodeURIComponent(me.referralLink)}&text=${encodeURIComponent("Bilimdon Arena'da men bilan o'yna! Viktorina, shaxmat, shashka va boshqa o'yinlar 🎮")}`); }}>Do'stni taklif qilish</button>
          <button className="btn small ghost" onClick={async () => {
            const ok = await navigator.clipboard?.writeText(me.referralLink).then(() => true, () => false);
            if (ok) { haptic.success(); setCopied(true); setTimeout(() => setCopied(false), 2000); } else openLink(`https://t.me/share/url?url=${encodeURIComponent(me.referralLink)}`);
          }}>{copied ? '✓ Nusxalandi' : 'Havolani nusxalash'}</button>
        </div>
      </section>

      <button className="support-card" onClick={() => openLink(SUPPORT_URL)}>
        <span className="big" aria-hidden>💬</span>
        <span className="grow"><b>Yordam va takliflar</b><small className="muted">Savol, xato yoki to'lov muammosi — @groupmini_games ga yozing</small></span>
        <span aria-hidden>›</span>
      </button>
    </div>
  );
}
