import { useEffect, useState } from 'react';
import { BADGES, skinById } from '@bilimdon/shared';
import { api, type Me, type ShopItem, type StarsProduct } from '../lib/api';
import { haptic, tg } from '../lib/telegram';
import { Coin } from '../components/Coin';
import { Emblem } from '../components/Emblem';

interface ShopData { coins: number; items: ShopItem[]; owned: { itemId: string; quantity: number }[]; starsProducts: StarsProduct[] }
interface Equipped { frame: string | null; badge: string | null; skins: Record<string, string> }

const SECTIONS: { cat: string; title: string; note: string }[] = [
  { cat: 'frame', title: 'Ramkalar', note: "Avataringiz atrofida — reytingda va profilda hamma ko'radi" },
  { cat: 'badge', title: 'Nishonlar', note: "Ismingiz yonida: Mini App reytingi va guruhdagi /reyting" },
  { cat: 'skin', title: "O'yin dizaynlari", note: 'Taxta va stol ranglari — duel paytida sizda ko\'rinadi' },
  { cat: 'boost', title: 'Foydali', note: 'Sarflanadi — bir nechta olish mumkin' },
];
const BOOST_ICON: Record<string, string> = { boost_streak: '🛡️', hint_daily: '💡' };

function Preview({ it, level }: { it: ShopItem; level: number }) {
  if (it.category === 'frame') return <Emblem level={level} frame={it.id} size={58} />;
  if (it.category === 'badge') return <span className="preview-emoji" aria-hidden>{BADGES[it.id]}</span>;
  if (it.category === 'skin') {
    const s = skinById(it.id);
    return <span className="preview-skin" aria-hidden style={{ ['--a' as string]: s?.colors[0], ['--b' as string]: s?.colors[1] }} />;
  }
  return <span className="preview-emoji" aria-hidden>{BOOST_ICON[it.id] ?? '✨'}</span>;
}

export function Shop({ me, onMe }: { me: Me; onMe: (patch: Partial<Me['user']>) => void }) {
  const [data, setData] = useState<ShopData | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const eq: Equipped = { frame: me.user.frame, badge: me.user.badge ?? null, skins: me.user.skins ?? {} };
  const load = () => api<ShopData>('/api/shop').then(setData).catch((e) => setMsg(e.message));
  useEffect(() => { void load(); }, []);

  const buy = async (it: ShopItem) => {
    setBusy(it.id);
    try {
      const r = await api<{ coins: number }>('/api/shop/buy', { method: 'POST', body: { itemId: it.id } });
      haptic.success(); onMe({ coins: r.coins }); setMsg(`${it.title} — sotib olindi`);
      await load();
      // sotib olingan bezakni darhol taqamiz
      if (it.category !== 'boost') await equip(it, true, true);
    } catch (e) { haptic.error(); setMsg((e as Error).message); }
    setBusy(null);
  };
  const equip = async (it: ShopItem, on: boolean, silent = false) => {
    try {
      const r = await api<Equipped>('/api/shop/equip', { method: 'POST', body: { itemId: it.id, on } });
      onMe({ frame: r.frame, badge: r.badge, skins: r.skins });
      if (!silent) { haptic.tap(); setMsg(on ? `${it.title} — taqildi` : `${it.title} — yechildi`); }
    } catch (e) { setMsg((e as Error).message); }
  };
  const payStars = async (p: StarsProduct) => {
    try {
      const { link } = await api<{ link: string }>('/api/payments/invoice', { method: 'POST', body: { sku: p.sku } });
      tg?.openInvoice(link, (status) => { if (status === 'paid') { haptic.success(); setMsg("To'lov qabul qilindi"); void load(); } });
    } catch (e) { setMsg((e as Error).message); }
  };
  if (!data) return <div className="screen"><div className="loader" aria-label="Yuklanmoqda" /></div>;
  const qty = new Map(data.owned.map((o) => [o.itemId, o.quantity]));
  const premium = data.starsProducts.find((p) => p.sku === 'premium_month');
  const isOn = (it: ShopItem) => it.category === 'frame' ? eq.frame === it.id : it.category === 'badge' ? eq.badge === it.id : it.gameSlug ? eq.skins[it.gameSlug] === it.id : false;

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

      {SECTIONS.map((s) => {
        const items = data.items.filter((i) => i.category === s.cat && i.priceCoins);
        if (!items.length) return null;
        return (
          <section key={s.cat}>
            <h3>{s.title}</h3>
            <p className="fine">{s.note}</p>
            <div className="shop-grid">
              {items.map((it) => {
                const n = qty.get(it.id) ?? 0;
                const consumable = it.category === 'boost';
                const owned = n > 0 && !consumable;
                const on = owned && isOn(it);
                return (
                  <div key={it.id} className={`shop-card${on ? ' on' : ''}`}>
                    <Preview it={it} level={me.user.level} />
                    <b className="shop-title">{it.title.replace(/^(Shaxmat|Shashka|Billiard): /, '').replace(/\s*\p{Extended_Pictographic}+$/u, '')}</b>
                    {it.gameSlug && it.category === 'skin' && <small className="muted">{it.title.split(':')[0]}</small>}
                    {it.description && consumable && <small className="muted">{it.description}</small>}
                    {consumable && n > 0 && <small className="have">Sizda: {n} ta</small>}
                    {owned
                      ? <button className={`btn small ${on ? 'ghost' : 'primary'}`} onClick={() => equip(it, !on)}>{on ? 'Yechish' : 'Taqish'}</button>
                      : <button className="btn small price" disabled={busy === it.id || data.coins < (it.priceCoins ?? 0)} onClick={() => buy(it)}><Coin size={16} />{it.priceCoins}</button>}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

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
    </div>
  );
}
