/** Admin panel: statistika, foydalanuvchilar (tanga, Premium, bloklash), do'kon narxlari, iqtisod sozlamalari. */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { haptic } from '../lib/telegram';

interface Stats { users: number; newToday: number; active24h: number; premium: number; banned: number; groups: number; payments: number; stars: number; online: number }
interface AdminUser { id: number; firstName: string; username: string | null; coins: number; level: number; isPremium: boolean; premiumUntil: string | null; isBanned: boolean; isAdmin: boolean; lastSeenAt: string | null }
interface Item { id: string; category: string; title: string; priceCoins: number | null; priceStars: number | null; isActive: boolean }
interface Economy { dailyCoinCap: number; referralRewardCoins: number; premiumMonthlyStars: number }
interface Sub { enabled: boolean; checkInGroups: boolean; exemptTelegramPremium: boolean; exemptAppPremium: boolean }

const CATEGORY: Record<string, string> = { frame: 'Ramka', badge: 'Nishon', skin: "O'yin dizayni", boost: 'Kuchaytirgich', coins: 'Tanga paketi', premium: 'Premium' };

const TABS = [['stats', 'Statistika'], ['users', 'Foydalanuvchilar'], ['prices', 'Narxlar'], ['settings', 'Sozlamalar']] as const;
type TabId = typeof TABS[number][0];

export function Admin() {
  const [tab, setTab] = useState<TabId>('stats');
  const [toast, setToast] = useState('');
  const say = useCallback((m: string) => { setToast(m); haptic.success(); setTimeout(() => setToast(''), 2500); }, []);
  const fail = useCallback((e: unknown) => { setToast(`Xato: ${(e as Error).message}`); haptic.error(); }, []);
  return (
    <div className="screen">
      <div className="chips" role="tablist">
        {TABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'chip on' : 'chip'} onClick={() => setTab(id)}>{l}</button>)}
      </div>
      {toast && <p className="toast" role="status">{toast}</p>}
      {tab === 'stats' && <StatsTab />}
      {tab === 'users' && <UsersTab say={say} fail={fail} />}
      {tab === 'prices' && <PricesTab say={say} fail={fail} />}
      {tab === 'settings' && <SettingsTab say={say} fail={fail} />}
    </div>
  );
}

function StatsTab() {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => { api<Stats>('/api/admin/stats').then(setS).catch(() => {}); }, []);
  if (!s) return <div className="loader" aria-label="Yuklanmoqda" />;
  const cells: [string, number][] = [
    ['Foydalanuvchilar', s.users], ['Bugun yangi', s.newToday], ['24 soatda faol', s.active24h],
    ['Premium', s.premium], ['Bloklangan', s.banned], ['Faol guruhlar', s.groups],
    ["To'lovlar", s.payments], ['Stars jami', s.stars], ['Hozir onlayn', s.online],
  ];
  return <><h3>Umumiy holat</h3><div className="admin-stats">{cells.map(([l, v]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}</div></>;
}

type Notify = { say: (m: string) => void; fail: (e: unknown) => void };

function UsersTab({ say, fail }: Notify) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'premium' | 'banned'>('all');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [sel, setSel] = useState<AdminUser | null>(null);
  const load = useCallback(() => {
    api<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(q)}&filter=${filter}`).then((r) => setUsers(r.users)).catch(fail);
  }, [q, filter, fail]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  const update = (u: AdminUser) => { setSel(u); setUsers((list) => list.map((x) => (x.id === u.id ? u : x))); };

  return (
    <>
      <input className="search" type="search" placeholder="Ism, @username yoki ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Foydalanuvchi qidirish" />
      <div className="chips" style={{ marginTop: 10 }}>
        {([['all', 'Hammasi'], ['premium', 'Premium'], ['banned', 'Bloklangan']] as const).map(([id, l]) =>
          <button key={id} className={filter === id ? 'chip on' : 'chip'} onClick={() => setFilter(id)}>{l}</button>)}
      </div>
      <ul className="list" style={{ marginTop: 10 }}>
        {users.map((u) => (
          <li key={u.id} className="row">
            <button className="game-main" onClick={() => setSel(u)}>
              <span className="grow">
                <span className="gtitle">{u.firstName || 'Nomsiz'} {u.username && <span className="muted">@{u.username}</span>}</span>
                <span className="muted">ID {u.id} · {u.coins} tanga · {u.level}-daraja</span>
              </span>
              {u.isPremium && <span className="tag gold">Premium</span>}
              {u.isBanned && <span className="tag red">Bloklangan</span>}
            </button>
          </li>
        ))}
        {!users.length && <li className="row muted">Hech kim topilmadi</li>}
      </ul>
      {sel && <UserSheet user={sel} onClose={() => setSel(null)} onChange={update} say={say} fail={fail} />}
    </>
  );
}

function UserSheet({ user, onClose, onChange, say, fail }: { user: AdminUser; onClose: () => void; onChange: (u: AdminUser) => void } & Notify) {
  const [amount, setAmount] = useState('100');
  const [days, setDays] = useState('30');
  const coins = async (sign: 1 | -1) => {
    try {
      const r = await api<{ balance: number }>(`/api/admin/users/${user.id}/coins`, { method: 'POST', body: { amount: sign * Math.abs(Number(amount)) } });
      onChange({ ...user, coins: r.balance }); say(`Balans: ${r.balance} tanga`);
    } catch (e) { fail(e); }
  };
  const premium = async (d: number) => {
    try {
      const r = await api<{ user: AdminUser }>(`/api/admin/users/${user.id}/premium`, { method: 'POST', body: { days: d } });
      onChange(r.user); say(d > 0 ? `Premium ${d} kunga berildi` : 'Premium bekor qilindi');
    } catch (e) { fail(e); }
  };
  const ban = async () => {
    try {
      const r = await api<{ user: AdminUser }>(`/api/admin/users/${user.id}/ban`, { method: 'POST', body: { banned: !user.isBanned } });
      onChange(r.user); say(r.user.isBanned ? 'Bloklandi' : 'Blokdan chiqarildi');
    } catch (e) { fail(e); }
  };
  return (
    <div className="sheet" role="dialog" aria-label={user.firstName} onClick={onClose}>
      <div className="sheet-body" onClick={(e) => e.stopPropagation()}>
        <h2>{user.firstName || 'Nomsiz'}</h2>
        <p>ID {user.id} · {user.coins} tanga{user.isPremium && user.premiumUntil ? ` · Premium ${new Date(user.premiumUntil).toLocaleDateString('uz')} gacha` : ''}</p>
        <h3>Tangalar</h3>
        <div className="inline">
          <input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Tanga miqdori" />
          <button className="btn small" onClick={() => coins(1)}>Qo'shish</button>
          <button className="btn small ghost" onClick={() => coins(-1)}>Ayirish</button>
        </div>
        <h3>Premium</h3>
        <div className="inline">
          <input type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} aria-label="Kunlar soni" />
          <button className="btn small gold" onClick={() => premium(Math.abs(Number(days)))}>Kun qo'shish</button>
          {user.isPremium && <button className="btn small ghost" onClick={() => premium(0)}>Bekor qilish</button>}
        </div>
        {!user.isAdmin && <button className={user.isBanned ? 'btn wide' : 'btn wide ghost'} onClick={ban}>{user.isBanned ? 'Blokdan chiqarish' : 'Bloklash'}</button>}
        <button className="btn ghost wide" onClick={onClose}>Yopish</button>
      </div>
    </div>
  );
}

function PricesTab({ say, fail }: Notify) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => { api<{ items: Item[] }>('/api/admin/shop').then((r) => setItems(r.items)).catch(fail); }, [fail]);
  const save = async (it: Item) => {
    try {
      const r = await api<{ item: Item }>(`/api/admin/shop/${it.id}`, { method: 'PATCH', body: { priceCoins: it.priceCoins, priceStars: it.priceStars, isActive: it.isActive } });
      setItems((l) => l.map((x) => (x.id === it.id ? r.item : x))); say(`${it.title}: saqlandi`);
    } catch (e) { fail(e); }
  };
  const edit = (id: string, patch: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const num = (v: string) => (v === '' ? null : Math.max(0, Math.round(Number(v))));
  return (
    <>
      <p className="lede">Do'kondagi narxlar. Bo'sh qoldirilgan narx — shu valyutada sotilmaydi.</p>
      <ul className="list">
        {items.map((it) => (
          <li key={it.id} className="row" style={{ flexWrap: 'wrap' }}>
            <div className="grow"><div className="gtitle">{it.title}</div><div className="muted">{CATEGORY[it.category] ?? it.category}</div></div>
            <div className="inline price-row">
              <label className="field">Tanga<input type="number" min={0} value={it.priceCoins ?? ''} onChange={(e) => edit(it.id, { priceCoins: num(e.target.value) })} /></label>
              <label className="field">Stars<input type="number" min={1} value={it.priceStars ?? ''} onChange={(e) => edit(it.id, { priceStars: num(e.target.value) })} /></label>
              <label className="field">Sotuvda<input type="checkbox" checked={it.isActive} onChange={(e) => edit(it.id, { isActive: e.target.checked })} /></label>
              <button className="btn small primary" onClick={() => save(it)}>Saqlash</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function SettingsTab({ say, fail }: Notify) {
  const [eco, setEco] = useState<Economy | null>(null);
  const [sub, setSub] = useState<Sub | null>(null);
  useEffect(() => {
    api<{ economy: Economy; subscription: Sub }>('/api/admin/settings').then((r) => { setEco(r.economy); setSub(r.subscription); }).catch(fail);
  }, [fail]);
  if (!eco || !sub) return <div className="loader" aria-label="Yuklanmoqda" />;
  const saveEco = () => api<Economy>('/api/admin/settings/economy', { method: 'PUT', body: eco }).then((r) => { setEco(r); say('Iqtisod sozlamalari saqlandi'); }).catch(fail);
  const toggle = (k: keyof Sub) => api<Sub>('/api/admin/settings/subscription', { method: 'PUT', body: { [k]: !sub[k] } }).then((r) => { setSub(r); say('Saqlandi'); }).catch(fail);
  const field = (k: keyof Economy, label: string) => (
    <label className="field">{label}<input type="number" min={0} value={eco[k]} onChange={(e) => setEco({ ...eco, [k]: Math.max(0, Math.round(Number(e.target.value))) })} /></label>
  );
  const SUB_LABELS: [keyof Sub, string][] = [['enabled', 'Majburiy obuna yoqilgan'], ['checkInGroups', 'Guruhlarda ham tekshirish'], ['exemptTelegramPremium', 'Telegram Premium istisno'], ['exemptAppPremium', 'Ilova Premium istisno']];
  return (
    <>
      <h3>Narxlar va mukofotlar</h3>
      <div className="form-grid">
        {field('premiumMonthlyStars', 'Premium (oyiga, Stars)')}
        {field('dailyCoinCap', "Kunlik tanga limiti (o'yinlardan)")}
        {field('referralRewardCoins', "Do'st taklif qilish mukofoti (tanga)")}
      </div>
      <button className="btn primary" onClick={saveEco}>Saqlash</button>
      <h3>Majburiy obuna</h3>
      <ul className="list">
        {SUB_LABELS.map(([k, l]) => (
          <li key={k} className="row"><span className="grow">{l}</span><input type="checkbox" checked={sub[k]} onChange={() => toggle(k)} aria-label={l} /></li>
        ))}
      </ul>
      <p className="fine">Kanallar bot orqali qo'shiladi: botga shaxsiy chatda /admin deb yozing.</p>
    </>
  );
}
