/** Hisob tarixi: tanga kirim/chiqimi (nima uchun) va Stars to'lovlari. */
import { useEffect, useState } from 'react';
import { api, type HistoryInfo } from '../lib/api';
import { Coin } from '../components/Coin';

const REASON: Record<string, string> = {
  game_reward: "O'yin mukofoti", purchase: "Do'kondan xarid", stars_topup: 'Stars bilan tanga sotib olish', referral: "Do'st taklif qilish",
  milestone: "Do'stlar bonusi", daily: 'Kunlik bonus', refund: 'Qaytarildi', quest: 'Kunlik vazifa', channel_task: 'Kanalga obuna vazifasi',
  tournament_prize: 'Turnir sovrini', group_license: 'Botni guruhda ishlatish (kunlik)', admin: 'Admin', admin_adjust: "Admin tomonidan o'zgartirildi", retire: "Eski buyum uchun qaytarildi",
  test: 'Test',
};
const PRODUCT: Record<string, string> = {
  premium_month: 'Premium (1 oy)', premium_gift_month: "Premium sovg'a", group_month: 'Guruh obunasi', glic: 'Botni guruhda ishlatish (oylik)',
};
const reason = (r: string) => REASON[r] ?? r.replace(/_/g, ' ');
const product = (p: string) => PRODUCT[p] ?? (p.startsWith('tour_') ? 'Turnir chiptasi' : p.startsWith('coins_') ? `${p.slice(6)} tanga paketi` : p);
const dt = (s: string) => new Date(s).toLocaleString('uz', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

export function History() {
  const [d, setD] = useState<HistoryInfo | null>(null);
  const [tab, setTab] = useState<'coins' | 'stars'>('coins');
  const [err, setErr] = useState('');
  const [more, setMore] = useState(false);
  useEffect(() => { api<HistoryInfo>('/api/history').then(setD).catch((e) => setErr(e.message)); }, []);
  const loadMore = async () => {
    if (!d) return;
    setMore(true);
    const r = await api<HistoryInfo>(`/api/history?before=${d.coins.at(-1)!.id}`).catch(() => null);
    if (r) setD({ ...d, coins: [...d.coins, ...r.coins], hasMore: r.hasMore });
    setMore(false);
  };
  if (err) return <div className="screen"><p className="error">{err}</p></div>;
  if (!d) return <div className="screen"><div className="loader" aria-label="Yuklanmoqda" /></div>;
  return (
    <div className="screen">
      <div className="hist-sum">
        <div><Coin size={26} /><b>{d.balance.toLocaleString('uz')}</b><small>balans</small></div>
        <div className="plus"><b>+{d.earned.toLocaleString('uz')}</b><small>jami kirim</small></div>
        <div className="minus"><b>−{d.spent.toLocaleString('uz')}</b><small>jami sarf</small></div>
        <div><b>{d.starsSpent.toLocaleString('uz')} ⭐</b><small>Stars to'lovlari</small></div>
      </div>
      <div className="chips" role="tablist">
        <button role="tab" aria-selected={tab === 'coins'} className={tab === 'coins' ? 'chip on' : 'chip'} onClick={() => setTab('coins')}>Tangalar</button>
        <button role="tab" aria-selected={tab === 'stars'} className={tab === 'stars' ? 'chip on' : 'chip'} onClick={() => setTab('stars')}>Stars</button>
      </div>
      {tab === 'coins' ? (
        !d.coins.length ? <p className="empty">Hali tanga harakati yo'q. O'ynang va vazifalarni bajaring!</p> : (
          <>
            <ul className="list hist">
              {d.coins.map((c) => (
                <li key={c.id} className="row">
                  <div className="grow"><div>{reason(c.reason)}</div><small className="muted">{dt(c.at)} · qoldiq {c.balanceAfter.toLocaleString('uz')}</small></div>
                  <b className={c.amount > 0 ? 'amt plus' : 'amt minus'}>{c.amount > 0 ? '+' : '−'}{Math.abs(c.amount).toLocaleString('uz')}</b>
                </li>
              ))}
            </ul>
            {d.hasMore && <button className="btn ghost" disabled={more} onClick={loadMore}>Yana ko'rsatish</button>}
          </>
        )
      ) : (
        !d.stars.length ? <p className="empty">Stars to'lovlari yo'q.</p> : (
          <ul className="list hist">
            {d.stars.map((p) => (
              <li key={p.id} className="row">
                <div className="grow"><div>{product(p.product)}</div><small className="muted">{dt(p.at)}{p.recurring ? ' · obuna yangilanishi' : ''}{p.status === 'refunded' ? ' · qaytarilgan' : ''}</small></div>
                <b className={p.status === 'refunded' ? 'amt plus' : 'amt'}>{p.status === 'refunded' ? '↩ ' : '−'}{p.stars} ⭐</b>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
