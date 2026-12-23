/** Admin panel: statistika, foydalanuvchilar (tanga, Premium, bloklash), do'kon narxlari, iqtisod sozlamalari. */
import { useCallback, useEffect, useState } from 'react';
import { getGame } from '@bilimdon/shared';
import { api } from '../lib/api';
import { PHASE, prizeText, type Prize, type Tournament } from './Tournaments';
import { haptic } from '../lib/telegram';

interface Stats { users: number; newToday: number; active24h: number; premium: number; banned: number; groups: number; paidGroups?: number; payments: number; stars: number; online: number }
interface AdminUser { id: number; firstName: string; username: string | null; coins: number; level: number; isPremium: boolean; premiumUntil: string | null; isBanned: boolean; isAdmin: boolean; lastSeenAt: string | null }
interface Item { id: string; category: string; title: string; priceCoins: number | null; priceStars: number | null; isActive: boolean }
interface Economy { dailyCoinCap: number; referralRewardCoins: number; premiumMonthlyStars: number }
interface Timing { answerSec: Record<string, number>; pauseSec: number; voteSec: number; soztopSec: number; zanjirTurnSec: number; zanjirJoinSec: number }
interface Sub { enabled: boolean; checkInGroups: boolean; exemptTelegramPremium: boolean; exemptAppPremium: boolean }
interface GroupAccessCfg { enabled: boolean; monthlyStars: number; trialDays: number }
interface Channel { id: number; title: string; username: string | null; chatId: number }
interface AdminGroup { id: number; title: string; username: string | null; isFree: boolean; paidUntil: string | null; access: 'off' | 'free' | 'paid' | 'trial' | 'expired'; until: string | null }

const CATEGORY: Record<string, string> = { frame: 'Ramka', badge: 'Nishon', skin: "O'yin dizayni", boost: 'Kuchaytirgich', coins: 'Tanga paketi', premium: 'Premium' };

const TABS = [['stats', 'Statistika'], ['users', 'Foydalanuvchilar'], ['tournaments', 'Turnirlar'], ['words', "So'zlar"], ['groups', 'Guruhlar'], ['prices', 'Narxlar'], ['settings', 'Sozlamalar']] as const;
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
      {tab === 'tournaments' && <TournamentsTab say={say} fail={fail} />}
      {tab === 'words' && <WordsTab say={say} fail={fail} />}
      {tab === 'groups' && <GroupsTab say={say} fail={fail} />}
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
    ['Premium', s.premium], ['Bloklangan', s.banned], ['Faol guruhlar', s.groups], ["Pullik guruhlar", s.paidGroups ?? 0],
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
  const [tm, setTm] = useState<Timing | null>(null);
  const [ga, setGa] = useState<GroupAccessCfg | null>(null);
  const [chs, setChs] = useState<Channel[]>([]);
  const [ref, setRef] = useState('');
  const loadAll = useCallback(() => {
    api<{ economy: Economy; subscription: Sub; timing: Timing; groupAccess: GroupAccessCfg; channels: Channel[] }>('/api/admin/settings')
      .then((r) => { setEco(r.economy); setSub(r.subscription); setTm(r.timing); setGa(r.groupAccess); setChs(r.channels); }).catch(fail);
  }, [fail]);
  useEffect(() => { loadAll(); }, [loadAll]);
  if (!eco || !sub || !tm || !ga) return <div className="loader" aria-label="Yuklanmoqda" />;
  const saveTiming = () => api<Timing>('/api/admin/settings/timing', { method: 'PUT', body: tm }).then((r) => { setTm(r); say("O'yin vaqtlari saqlandi. Keyingi o'yindan kuchga kiradi."); }).catch(fail);
  const sec = (v: string) => Math.max(1, Math.round(Number(v) || 0));
  const saveEco = () => api<Economy>('/api/admin/settings/economy', { method: 'PUT', body: eco }).then((r) => { setEco(r); say('Iqtisod sozlamalari saqlandi'); }).catch(fail);
  const saveGa = (patch: Partial<GroupAccessCfg>) => api<GroupAccessCfg>('/api/admin/settings/groupAccess', { method: 'PUT', body: { ...ga, ...patch } })
    .then((r) => { setGa(r); say('Guruh obunasi saqlandi'); }).catch(fail);
  const addCh = () => api('/api/admin/channels/by-ref', { method: 'POST', body: { ref } }).then(() => { setRef(''); say("Kanal qo'shildi"); loadAll(); }).catch(fail);
  const rmCh = (id: number) => api(`/api/admin/channels/${id}`, { method: 'DELETE' }).then(() => { say("Kanal o'chirildi"); loadAll(); }).catch(fail);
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
      <h3>O'yin vaqtlari (soniya)</h3>
      <p className="fine">Guruh o'yinlarida bitta savolga javob berish vaqti. Ruxsat: 2–120 soniya.</p>
      <div className="form-grid">
        {Object.entries(tm.answerSec).map(([slug, v]) => (
          <label key={slug} className="field">{getGame(slug) ? `${getGame(slug)!.emoji} ${getGame(slug)!.title}` : slug}
            <input type="number" min={2} max={120} value={v} onChange={(e) => setTm({ ...tm, answerSec: { ...tm.answerSec, [slug]: sec(e.target.value) } })} /></label>
        ))}
        <label className="field">Savollar orasidagi tanaffus
          <input type="number" min={1} max={30} value={tm.pauseSec} onChange={(e) => setTm({ ...tm, pauseSec: sec(e.target.value) })} /></label>
        <label className="field">Viktorina mavzusiga ovoz berish
          <input type="number" min={3} max={60} value={tm.voteSec} onChange={(e) => setTm({ ...tm, voteSec: sec(e.target.value) })} /></label>
        <label className="field">🎤 So'z top: tushuntirish vaqti
          <input type="number" min={30} max={600} value={tm.soztopSec} onChange={(e) => setTm({ ...tm, soztopSec: sec(e.target.value) })} /></label>
        <label className="field">🔗 So'z zanjiri: javob vaqti
          <input type="number" min={5} max={120} value={tm.zanjirTurnSec} onChange={(e) => setTm({ ...tm, zanjirTurnSec: sec(e.target.value) })} /></label>
        <label className="field">🔗 So'z zanjiri: qo'shilish vaqti
          <input type="number" min={10} max={180} value={tm.zanjirJoinSec} onChange={(e) => setTm({ ...tm, zanjirJoinSec: sec(e.target.value) })} /></label>
      </div>
      <div className="inline">
        <button className="btn primary" onClick={saveTiming}>Vaqtlarni saqlash</button>
        <button className="btn ghost small" onClick={() => setTm({ ...tm, answerSec: Object.fromEntries(Object.keys(tm.answerSec).map((k) => [k, tm.answerSec.quiz ?? 3])) })}>Hammasiga viktorina vaqtini qo'yish</button>
      </div>

      <h3>Majburiy obuna</h3>
      <ul className="list">
        {SUB_LABELS.map(([k, l]) => (
          <li key={k} className="row"><span className="grow">{l}</span><input type="checkbox" checked={sub[k]} onChange={() => toggle(k)} aria-label={l} /></li>
        ))}
      </ul>
      <h3>Majburiy kanallar <small className="muted">{chs.length}/2</small></h3>
      {chs.length > 0 && (
        <ul className="list">
          {chs.map((c) => <li key={c.id} className="row"><span className="grow">{c.title}{c.username && <small className="muted"> @{c.username.replace(/^@/, '')}</small>}</span><button className="btn small ghost" onClick={() => rmCh(c.id)}>O'chirish</button></li>)}
        </ul>
      )}
      {chs.length < 2 && (
        <>
          <p className="fine">1) Botni kanalga <b>admin</b> qiling. 2) Kanal havolasini yozing va «Qo'shish» ni bosing. Yopiq kanal bo'lsa — botga shaxsiy chatda /admin yozib, kanaldan postni forward qiling.</p>
          <div className="inline">
            <input className="search" placeholder="@kanal yoki https://t.me/kanal" value={ref} onChange={(e) => setRef(e.target.value)} />
            <button className="btn primary" disabled={!ref.trim()} onClick={addCh}>Qo'shish</button>
          </div>
        </>
      )}

      <h3>Guruh obunasi (pullik)</h3>
      <p className="fine">Yoqilsa, guruhda o'yin boshlash uchun oylik Stars to'lovi kerak bo'ladi. Istalgan a'zo to'laydi, obuna har oy avtomatik yangilanadi. Yangi guruhlarga sinov muddati beriladi. Hamkor guruhlarni «Guruhlar» bo'limida bepul qiling (yoki guruhda /tekin yozing).</p>
      <ul className="list">
        <li className="row"><span className="grow">Guruh obunasi yoqilgan</span><input type="checkbox" checked={ga.enabled} onChange={() => saveGa({ enabled: !ga.enabled })} aria-label="Guruh obunasi" /></li>
      </ul>
      <div className="form-grid">
        <label className="field">Oylik narx (Stars)<input type="number" min={1} value={ga.monthlyStars} onChange={(e) => setGa({ ...ga, monthlyStars: Math.max(1, Math.round(Number(e.target.value) || 1)) })} /></label>
        <label className="field">Bepul sinov (kun)<input type="number" min={0} max={90} value={ga.trialDays} onChange={(e) => setGa({ ...ga, trialDays: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
      </div>
      <button className="btn primary" onClick={() => saveGa({})}>Saqlash</button>
    </>
  );
}

type AdminTournament = Tournament & { starsCollected: number };
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Turnir yaratish va boshqarish: o'yin, vaqt, Stars narxi, sovrinlar */
function TournamentsTab({ say, fail }: Notify) {
  const [list, setList] = useState<AdminTournament[]>([]);
  const [games, setGames] = useState<string[]>([]);
  const [form, setForm] = useState(() => ({
    title: '', gameSlug: 'quiz', startsAt: localInput(new Date(Date.now() + 10 * 60_000)), endsAt: localInput(new Date(Date.now() + 24 * 3600_000)),
    entryFeeStars: 0, prizes: [{ place: 1, coins: 1000, premiumDays: 7 }, { place: 2, coins: 500, premiumDays: 0 }, { place: 3, coins: 250, premiumDays: 0 }] as Prize[],
  }));
  const load = useCallback(() => api<{ games: string[]; tournaments: AdminTournament[] }>('/api/admin/tournaments')
    .then((r) => { setGames(r.games); setList(r.tournaments); }).catch(fail), [fail]);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    try {
      await api('/api/admin/tournaments', { method: 'POST', body: {
        title: form.title.trim(), gameSlug: form.gameSlug, entryFeeStars: form.entryFeeStars,
        startsAt: new Date(form.startsAt).toISOString(), endsAt: new Date(form.endsAt).toISOString(),
        prizes: form.prizes.filter((p) => p.coins || p.premiumDays).map((p) => ({ place: p.place, coins: p.coins || undefined, premiumDays: p.premiumDays || undefined })),
      } });
      say('Turnir yaratildi'); setForm({ ...form, title: '' }); void load();
    } catch (e) { fail(e); }
  };
  const act = async (t: AdminTournament, action: 'finish' | 'cancel') => {
    const q = action === 'finish' ? `«${t.title}» hozir yakunlansinmi? Sovrinlar darhol beriladi.` : `«${t.title}» bekor qilinsinmi?${t.starsCollected ? ` ${t.starsCollected} ⭐ qatnashchilarga qaytariladi.` : ''}`;
    if (!window.confirm(q)) return;
    try {
      const r = await api<{ refunded?: number }>(`/api/admin/tournaments/${t.id}/${action}`, { method: 'POST' });
      say(action === 'finish' ? 'Turnir yakunlandi, sovrinlar berildi' : `Bekor qilindi${r.refunded ? `, ${r.refunded} ta to'lov qaytarildi` : ''}`);
      void load();
    } catch (e) { fail(e); }
  };
  const setPrize = (i: number, patch: Partial<Prize>) => setForm({ ...form, prizes: form.prizes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const n = (v: string) => Math.max(0, Math.round(Number(v) || 0));

  return (
    <>
      <h3>Yangi turnir</h3>
      <div className="form-grid">
        <label className="field" style={{ gridColumn: '1 / -1' }}>Nomi<input value={form.title} maxLength={60} placeholder="Masalan: Bayroq kubogi" onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
        <label className="field">O'yin
          <select value={form.gameSlug} onChange={(e) => setForm({ ...form, gameSlug: e.target.value })}>
            {games.map((g) => <option key={g} value={g}>{getGame(g) ? `${getGame(g)!.emoji} ${getGame(g)!.title}` : g}</option>)}
          </select></label>
        <label className="field">Kirish narxi (⭐ Stars, 0 = bepul)<input type="number" min={0} value={form.entryFeeStars} onChange={(e) => setForm({ ...form, entryFeeStars: n(e.target.value) })} /></label>
        <label className="field">Boshlanishi<input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
        <label className="field">Tugashi<input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></label>
      </div>
      <p className="fine">Sovrinlar (ichki): tanga va Premium kunlar. Bo'sh qatorlar hisobga olinmaydi.</p>
      {form.prizes.map((p, i) => (
        <div key={p.place} className="inline prize-row">
          <b>{['🥇', '🥈', '🥉'][i] ?? `${p.place}.`}</b>
          <label className="field">Tanga<input type="number" min={0} value={p.coins ?? 0} onChange={(e) => setPrize(i, { coins: n(e.target.value) })} /></label>
          <label className="field">Premium kun<input type="number" min={0} max={365} value={p.premiumDays ?? 0} onChange={(e) => setPrize(i, { premiumDays: n(e.target.value) })} /></label>
        </div>
      ))}
      <button className="btn primary" disabled={form.title.trim().length < 3} onClick={create}>Turnirni yaratish</button>

      <h3>Turnirlar</h3>
      <ul className="list">
        {list.map((t) => (
          <li key={t.id} className="row" style={{ flexWrap: 'wrap' }}>
            <div className="grow">
              <div className="gtitle">{t.emoji} {t.title} <span className="tag">{PHASE[t.phase]}</span></div>
              <div className="muted">{t.gameTitle} · {t.players} qatnashchi · {t.entryFeeStars ? `${t.entryFeeStars} ⭐ (yig'ildi: ${t.starsCollected} ⭐)` : 'bepul'}</div>
              <div className="fine">{new Date(t.startsAt).toLocaleString('uz')} – {new Date(t.endsAt).toLocaleString('uz')}{t.prizes[0] ? ` · 🥇 ${prizeText(t.prizes[0])}` : ''}</div>
            </div>
            {(t.phase === 'upcoming' || t.phase === 'running' || t.phase === 'ended') && (
              <div className="inline">
                {t.phase !== 'upcoming' && <button className="btn small primary" onClick={() => act(t, 'finish')}>Yakunlash</button>}
                <button className="btn small ghost" onClick={() => act(t, 'cancel')}>Bekor qilish</button>
              </div>
            )}
          </li>
        ))}
        {!list.length && <li className="row muted">Hali turnir yo'q</li>}
      </ul>
    </>
  );
}

/** So'z top va So'z zanjiri uchun qo'shimcha so'zlar */
function WordsTab({ say, fail }: Notify) {
  const [game, setGame] = useState<'soztop' | 'zanjir'>('soztop');
  const [data, setData] = useState<{ builtIn: number; words: { id: number; word: string }[] } | null>(null);
  const [text, setText] = useState('');
  const load = useCallback(() => api<{ builtIn: number; words: { id: number; word: string }[] }>(`/api/admin/words?game=${game}`).then(setData).catch(fail), [game, fail]);
  useEffect(() => { setData(null); void load(); }, [load]);
  const add = async () => {
    const words = text.split(/[\n,]+/).map((w) => w.trim()).filter(Boolean);
    if (!words.length) return;
    try {
      const r = await api<{ added: number; skipped: number }>('/api/admin/words', { method: 'POST', body: { game, words } });
      say(`${r.added} ta so'z qo'shildi${r.skipped ? `, ${r.skipped} tasi o'tkazib yuborildi (takror yoki ro'yxatda bor)` : ''}`);
      setText(''); void load();
    } catch (e) { fail(e); }
  };
  const del = (id: number) => api(`/api/admin/words/${id}`, { method: 'DELETE' }).then(() => { say("O'chirildi"); void load(); }).catch(fail);
  return (
    <>
      <div className="chips" role="tablist" style={{ marginTop: 12 }}>
        {([['soztop', "🎤 So'z top"], ['zanjir', "🔗 So'z zanjiri lug'ati"]] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={game === id} className={game === id ? 'chip on' : 'chip'} onClick={() => setGame(id)}>{l}</button>
        ))}
      </div>
      <p className="fine">
        {game === 'soztop'
          ? `Boshlovchi tushuntiradigan so'zlar. Ichki ro'yxatda ${data?.builtIn ?? '…'} ta so'z bor; bu yerda qo'shganlaringiz ham o'yinga tushadi. Ikki so'zli ibora ham bo'ladi (masalan: kosmik kema).`
          : `O'yinchi aytgan so'z lug'atda bo'lishi kerak. Lug'atda ${data?.builtIn ?? '…'} ta so'z bor; u yerda yo'q to'g'ri so'zlarni shu yerga qo'shing.`}
      </p>
      <label className="field">Har qatorga bitta so'z (yoki vergul bilan)
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={game === 'soztop' ? 'samovar\nkosmik kema' : "qo'g'irchoqboz"} /></label>
      <button className="btn primary" disabled={!text.trim()} onClick={add}>Qo'shish</button>
      <h3>Qo'shilgan so'zlar {data && <small className="muted">{data.words.length}</small>}</h3>
      {data?.words.length ? (
        <ul className="list">
          {data.words.map((w) => <li key={w.id} className="row"><span className="grow">{w.word}</span><button className="btn small ghost" onClick={() => del(w.id)}>O'chirish</button></li>)}
        </ul>
      ) : <p className="empty">Hali qo'shilmagan. Ichki ro'yxat ishlayapti.</p>}
    </>
  );
}

/** Guruhlar: obuna holati, bepul (hamkor) qilish, muddat qo'shish */
function GroupsTab({ say, fail }: Notify) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'paid' | 'free' | 'expired'>('all');
  const [data, setData] = useState<{ groups: AdminGroup[]; settings: GroupAccessCfg } | null>(null);
  const load = useCallback(() => {
    api<{ groups: AdminGroup[]; settings: GroupAccessCfg }>(`/api/admin/groups?filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ''}`).then(setData).catch(fail);
  }, [q, filter, fail]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const act = (g: AdminGroup, body: { isFree?: boolean; addDays?: number }, msg: string) =>
    api(`/api/admin/groups/${g.id}`, { method: 'POST', body }).then(() => { say(msg); load(); }).catch(fail);
  const LABEL: Record<AdminGroup['access'], string> = { off: 'Bepul (obuna o\'chiq)', free: '🤝 Hamkor — bepul', paid: '✅ To\'langan', trial: '🎁 Sinov', expired: '🔒 Tugagan' };
  const date = (d: string | null) => (d ? new Date(d).toLocaleDateString('uz') : '');
  return (
    <>
      {data && !data.settings.enabled && <p className="fine">Guruh obunasi hozir o'chiq — barcha guruhlar bepul. Yoqish: Sozlamalar → Guruh obunasi.</p>}
      <input className="search" placeholder="Guruh nomi bo'yicha qidirish" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" style={{ marginTop: 10 }}>
        {([['all', 'Barchasi'], ['paid', "To'langan"], ['free', 'Bepul'], ['expired', 'Tugagan']] as const).map(([id, l]) => (
          <button key={id} className={filter === id ? 'chip on' : 'chip'} onClick={() => setFilter(id)}>{l}</button>
        ))}
      </div>
      {!data ? <div className="loader" aria-label="Yuklanmoqda" /> : !data.groups.length ? <p className="empty">Guruh topilmadi.</p> : (
        <ul className="list">
          {data.groups.map((g) => (
            <li key={g.id} className="row" style={{ flexWrap: 'wrap' }}>
              <span className="grow">{g.title}{g.username && <small className="muted"> @{g.username}</small>}
                <div className="muted">{LABEL[g.access]}{g.until && g.access !== 'free' ? ` · ${date(g.until)} gacha` : ''}</div></span>
              <button className="btn small ghost" onClick={() => act(g, { isFree: !g.isFree }, g.isFree ? 'Bepul kirish olib qo\'yildi' : 'Guruh bepul qilindi')}>{g.isFree ? 'Bepulni olish' : 'Bepul qilish'}</button>
              <button className="btn small" onClick={() => act(g, { addDays: 30 }, '+30 kun qo\'shildi')}>+30 kun</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
