import { useEffect, useState } from 'react';
import { api, type ShopItem, type StarsProduct } from '../lib/api';
import { haptic, tg } from '../lib/telegram';
import { Coin } from '../components/Coin';

interface ShopData { coins: number; items: ShopItem[]; owned: { itemId: string }[]; starsProducts: StarsProduct[] }
const SECTIONS: { cat: string; title: string; note?: string }[] = [
  { cat: 'frame', title: 'Profil ramkalari' },
  { cat: 'badge', title: 'Nishonlar' },
  { cat: 'skin', title: "O'yin skinlari" },
  { cat: 'boost', title: 'Quiz boostlari', note: 'Rasmiy turnirlarda adolat uchun ishlatib bo\'lmaydi.' },
];

export function Shop({ onCoins }: { onCoins: (c: number) => void }) {
  const [data, setData] = useState<ShopData | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => api<ShopData>('/api/shop').then(setData).catch((e) => setMsg(e.message));
  useEffect(() => { void load(); }, []);

  const buy = async (it: ShopItem) => {
    try {
      const r = await api<{ coins: number }>('/api/shop/buy', { method: 'POST', body: { itemId: it.id } });
      haptic.success(); onCoins(r.coins); setMsg(`${it.title} sotib olindi`); void load();
    } catch (e) { haptic.error(); setMsg((e as Error).message); }
  };
  const payStars = async (p: StarsProduct) => {
    try {
      const { link } = await api<{ link: string }>('/api/payments/invoice', { method: 'POST', body: { sku: p.sku } });
      tg?.openInvoice(link, (status) => { if (status === 'paid') { haptic.success(); setMsg("To'lov qabul qilindi"); void load(); } });
    } catch (e) { setMsg((e as Error).message); }
  };
  if (!data) return <div className="screen"><p className="muted">Yuklanmoqda…</p></div>;
  const owned = new Set(data.owned.map((o) => o.itemId));
  const premium = data.starsProducts.find((p) => p.sku === 'premium_month');

  return (
    <div className="screen">
      <div className="shop-head">
        <div>
          <h1 className="page-title">Do'kon</h1>
          <p className="balance"><Coin size={28} /><b>{data.coins.toLocaleString('uz')}</b> tanga</p>
        </div>
        <Coin size={104} label="Bilimdon tangasi" />
      </div>
      {msg && <p className="toast" role="status">{msg}</p>}

      {premium && (
        <section className="premium">
          <h2>Bilimdon Premium</h2>
          <ul>
            <li>Fanlar bo'yicha batafsil statistika</li>
            <li>Cheksiz shaxsiy testlar</li>
            <li>Maxsus profil kartasi va guruhda VIP belgisi</li>
            <li>Do'stga Premium sovg'a qilish</li>
          </ul>
          <button className="btn gold wide" onClick={() => payStars(premium)}>Oyiga {premium.stars} ⭐ bilan ulanish</button>
        </section>
      )}

      <section>
        <h3>Tanga to'plamlari</h3>
        <div className="packs">
          {data.starsProducts.filter((p) => p.sku.startsWith('coins_')).map((p, i) => (
            <button key={p.sku} className="pack" onClick={() => payStars(p)}>
              <span className="stack" aria-hidden>{Array.from({ length: Math.min(3, 1 + i) }, (_, k) => <Coin key={k} size={34} />)}</span>
              <b>{p.title}</b><span>{p.stars} ⭐</span>
            </button>
          ))}
        </div>
      </section>

      {SECTIONS.map((s) => {
        const items = data.items.filter((i) => i.category === s.cat && i.priceCoins);
        if (!items.length) return null;
        return (
          <section key={s.cat}>
            <h3>{s.title}</h3>
            {s.note && <p className="fine">{s.note}</p>}
            <ul className="list">
              {items.map((it) => (
                <li key={it.id} className="row">
                  <span className={`swatch ${it.id}`} aria-hidden />
                  <span className="grow">{it.title}</span>
                  {owned.has(it.id) && it.category !== 'boost'
                    ? <span className="muted">Sizda bor</span>
                    : <button className="btn small" disabled={data.coins < (it.priceCoins ?? 0)} onClick={() => buy(it)}>{it.priceCoins} tanga</button>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
