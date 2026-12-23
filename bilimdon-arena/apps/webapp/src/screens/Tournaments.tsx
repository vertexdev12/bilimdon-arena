/** Turnirlar: ro'yxat (bosh sahifada) va bitta turnir sahifasi — qo'shilish (Stars), o'ynash, jadval. */
import { useCallback, useEffect, useState } from 'react';
import { api, isDemo } from '../lib/api';
import { haptic, openLink, tg } from '../lib/telegram';
import type { Overlay } from '../App';

export interface Prize { place: number; coins?: number; premiumDays?: number; stars?: number }
export interface Tournament {
  id: number; title: string; gameSlug: string; gameTitle: string; emoji: string; startsAt: string; endsAt: string;
  phase: 'upcoming' | 'running' | 'ended' | 'finished' | 'cancelled'; entryFeeStars: number; prizes: Prize[];
  sponsorName: string | null; mode: 'best' | 'single'; players: number; maxAttempts?: number;
  me?: { joined: boolean; played: boolean; score: number; place: number | null; attempts?: number; allowedAttempts?: number } | null;
}
interface Row { rank: number; id: number; name: string; score: number; timeMs: number }

const fmt = (d: string) => new Date(d).toLocaleString('uz', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const PHASE: Record<Tournament['phase'], string> = { upcoming: 'Tez orada', running: 'Ketmoqda', ended: 'Yakunlanmoqda', finished: 'Tugadi', cancelled: 'Bekor qilindi' };
export const prizeText = (p: Prize) => [p.stars ? `${p.stars} ⭐ Stars` : '', p.coins ? `${p.coins} tanga` : '', p.premiumDays ? `${p.premiumDays} kun Premium` : ''].filter(Boolean).join(' + ');
const medal = (n: number) => ['🥇', '🥈', '🥉'][n - 1] ?? `${n}.`;

function left(t: Tournament) {
  const target = new Date(t.phase === 'upcoming' ? t.startsAt : t.endsAt).getTime();
  const m = Math.max(0, Math.round((target - Date.now()) / 60_000));
  const s = m >= 1440 ? `${Math.floor(m / 1440)} kun` : m >= 60 ? `${Math.floor(m / 60)} soat ${m % 60} daq` : `${m} daq`;
  return t.phase === 'upcoming' ? `${s}dan keyin boshlanadi` : `tugashiga ${s}`;
}

/** Bosh sahifadagi ro'yxat: faqat ketayotgan va kelgusi turnirlar */
export function TournamentList({ open }: { open: (o: Overlay) => void }) {
  const [list, setList] = useState<Tournament[]>([]);
  useEffect(() => { api<{ tournaments: Tournament[] }>('/api/tournaments').then((r) => setList(r.tournaments.filter((t) => t.phase === 'running' || t.phase === 'upcoming'))).catch(() => {}); }, []);
  if (!list.length) return null;
  return (
    <section>
      <h3>🏆 Turnirlar</h3>
      <ul className="list">
        {list.map((t) => (
          <li key={t.id} className="row">
            <button className="game-main" onClick={() => open({ kind: 'tournament', id: t.id })}>
              <span className="emoji" aria-hidden>{t.emoji}</span>
              <span className="grow">
                <span className="gtitle">{t.title}</span>
                <span className="muted">{t.gameTitle} · {t.players} qatnashchi · {left(t)}</span>
                {t.prizes[0] && <span className="where">🥇 {prizeText(t.prizes[0])}</span>}
              </span>
              <span className={t.entryFeeStars ? 'tag gold' : 'tag'}>{t.entryFeeStars ? `${t.entryFeeStars} ⭐` : 'Bepul'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TournamentView({ id, open }: { id: number; open: (o: Overlay) => void }) {
  const [t, setT] = useState<Tournament | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [playLink, setPlayLink] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api<{ tournament: Tournament; standings: Row[]; playLink: string }>(`/api/tournaments/${id}`)
    .then((r) => { setT(r.tournament); setRows(r.standings); setPlayLink(r.playLink); }).catch((e) => setMsg(e.message)), [id]);
  useEffect(() => { void load(); }, [load]);
  if (!t) return msg ? <p className="error">{msg}</p> : <div className="loader" aria-label="Yuklanmoqda" />;
  const me = t.me;

  const join = async () => {
    setMsg('');
    try {
      const r = await api<{ joined?: boolean; invoiceLink?: string }>(`/api/tournaments/${id}/join`, { method: 'POST' });
      if (r.invoiceLink) {
        if (!tg) return setMsg("Stars to'lovi faqat Telegram ichida ishlaydi");
        tg.openInvoice(r.invoiceLink, (status) => {
          if (status === 'paid') { haptic.success(); setMsg(me?.joined ? "To'lov qabul qilindi — yangi urinish ochildi!" : "To'lov qabul qilindi — siz qatnashchisiz!"); setTimeout(() => void load(), 1500); }
          else if (status === 'failed') setMsg("To'lov amalga oshmadi");
        });
      } else { haptic.success(); void load(); }
    } catch (e) { haptic.error(); setMsg((e as Error).message); }
  };
  const play = () => (t.gameSlug === 'bolta' ? open({ kind: 'bolta' }) : openLink(playLink));
  const open_ = t.phase === 'upcoming' || t.phase === 'running';
  const max = t.maxAttempts ?? 1;
  const used = me?.attempts ?? (me?.played ? 1 : 0);
  const allowed = me?.allowedAttempts ?? (me?.joined ? 1 : 0);
  const canPlay = !!me?.joined && (t.mode === 'best' || used < allowed);
  const canBuyMore = t.mode === 'single' && !!me?.joined && t.entryFeeStars > 0 && used >= allowed && allowed < max;

  return (
    <div className="screen">
      <div className="tour-hero">
        <span className="tour-emoji" aria-hidden>{t.emoji}</span>
        <div>
          <h2>{t.title}</h2>
          <p className="muted">{t.gameTitle} · {PHASE[t.phase]}{open_ ? ` · ${left(t)}` : ''}</p>
          {t.sponsorName && <p className="fine">Homiy: {t.sponsorName}</p>}
        </div>
      </div>

      <dl className="tour-facts">
        <div><dt>Kirish</dt><dd>{t.entryFeeStars ? `${t.entryFeeStars} ⭐` : 'Bepul'}</dd></div>
        <div><dt>Qatnashchi</dt><dd>{t.players}</dd></div>
        {t.mode === 'single' && <div><dt>Urinishlar</dt><dd>{me?.joined ? `${used} / ${max}` : `${max} tagacha`}</dd></div>}
        <div><dt>Vaqt</dt><dd>{fmt(t.startsAt)} – {fmt(t.endsAt)}</dd></div>
      </dl>

      {t.prizes.length > 0 && (
        <section>
          <h3>Sovrinlar</h3>
          <ul className="prizes">{t.prizes.map((p) => <li key={p.place}><b>{medal(p.place)}</b> {prizeText(p)}</li>)}</ul>
        </section>
      )}

      <p className="fine">
        {t.mode === 'single'
          ? `Hamma qatnashchiga bir xil savollar, botda o'ynaladi. ${max > 1 ? `${max} tagacha urinish${t.entryFeeStars ? ` (har biri ${t.entryFeeStars} ⭐)` : ''} — eng yaxshi natijangiz hisoblanadi.` : 'Bitta urinish.'} Ko'p to'g'ri javob bergan, teng bo'lsa tezroq javob bergan yuqorida.`
          : "Turnir davomida istalgancha o'ynang — eng yaxshi natijangiz hisoblanadi."}
        {t.prizes.some((p) => p.stars) && " Stars sovrinlari g'oliblarga admin tomonidan yuboriladi."}
      </p>

      {msg && <p className="toast" role="status">{msg}</p>}
      <div className="actions">
        {open_ && !me?.joined && <button className="btn gold wide" onClick={join}>{t.entryFeeStars ? `Qatnashish — ${t.entryFeeStars} ⭐` : 'Qatnashish (bepul)'}</button>}
        {t.phase === 'running' && canPlay && <button className="btn primary wide" onClick={play}>▶️ O'ynash{t.mode === 'single' && max > 1 ? ` (${used + 1}-urinish)` : ''}</button>}
        {open_ && canBuyMore && <button className="btn gold wide" onClick={join}>🔁 Yana urinish — {t.entryFeeStars} ⭐ ({allowed + 1}/{max})</button>}
        {me?.joined && t.mode === 'single' && used > 0 && open_ && <p className="muted">Eng yaxshi natijangiz: {me.score} ta to'g'ri · {used}/{max} urinish ishlatildi.{!canPlay && !canBuyMore ? " Natijalar turnir tugagach e'lon qilinadi." : ''}</p>}
        {me?.joined && t.phase === 'upcoming' && <p className="muted">Siz qatnashchisiz. Turnir boshlanganda o'ynash tugmasi chiqadi.</p>}
        {me?.place && <p className="status">Sizning o'rningiz: {medal(me.place)}</p>}
      </div>

      <h3>Jadval</h3>
      {rows.length ? (
        <ol className="board">
          {rows.map((r) => (
            <li key={r.id} className={r.rank <= 3 ? `top top${r.rank}` : ''}>
              <span className="rank">{r.rank}</span><span className="grow">{r.name}</span><b>{r.score}</b>
              <small>{t.mode === 'single' ? `to'g'ri · ${(r.timeMs / 1000).toFixed(1)}s` : 'ochko'}</small>
            </li>
          ))}
        </ol>
      ) : <p className="empty">Hali qatnashchi yo'q. Birinchi bo'ling!</p>}
      {isDemo && <p className="fine">Demo rejim: to'lov va o'yin Telegram ichida ishlaydi.</p>}
    </div>
  );
}
