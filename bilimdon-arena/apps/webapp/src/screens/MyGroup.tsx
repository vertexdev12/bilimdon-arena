/** Botni o'z guruhida ishlatish: narxlar, to'lov (Stars yoki tanga), litsenziyalarim va keyingi to'lov sanasi. */
import { useCallback, useEffect, useState } from 'react';
import { api, type License, type LicensesInfo } from '../lib/api';
import { haptic, openLink, tg } from '../lib/telegram';
import { Coin } from '../components/Coin';

const dt = (s: string) => new Date(s).toLocaleString('uz', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export function MyGroup({ onCoins }: { onCoins: (coins: number) => void }) {
  const [d, setD] = useState<LicensesInfo | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<LicensesInfo>('/api/licenses').then(setD).catch((e) => setMsg(e.message)), []);
  useEffect(() => { void load(); }, [load]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setMsg('');
    try { await f(); } catch (e) { haptic.error(); setMsg((e as Error).message); }
    setBusy(false);
  };
  const payStars = (licenseId?: number) => run(async () => {
    const { invoiceLink } = await api<{ invoiceLink: string }>('/api/licenses/stars', { method: 'POST', body: { licenseId } });
    if (!tg) throw new Error("Stars to'lovi faqat Telegram ichida ishlaydi");
    tg.openInvoice(invoiceLink, (st) => {
      if (st === 'paid') { haptic.success(); setMsg("✅ To'lov qabul qilindi! Endi botni guruhingizga qo'shing va admin qiling."); setTimeout(() => void load(), 1500); }
    });
  });
  const payCoins = (licenseId?: number) => run(async () => {
    const r = await api<LicensesInfo & { coins: number }>('/api/licenses/coins', { method: 'POST', body: { licenseId } });
    setD(r); onCoins(r.coins); haptic.success();
    setMsg(`✅ Faollashtirildi. Har kuni 00:00 da ${r.dailyCoins} tanga yechiladi.`);
  });
  const auto = (l: License, on: boolean) => run(async () => {
    setD({ ...(await api<LicensesInfo>(`/api/licenses/${l.id}/auto`, { method: 'POST', body: { on } })), coins: d!.coins });
    setMsg(on ? "Kunlik to'lov yoqildi" : "Kunlik to'lov to'xtatildi — bugun 23:59 gacha ishlaydi");
  });
  const unbind = (l: License) => run(async () => {
    setD({ ...(await api<LicensesInfo>(`/api/licenses/${l.id}/unbind`, { method: 'POST' })), coins: d!.coins });
    setMsg("Guruhdan ajratildi — endi botni boshqa guruhga qo'shishingiz mumkin");
  });

  if (!d) return <div className="screen">{msg ? <p className="error">{msg}</p> : <div className="loader" aria-label="Yuklanmoqda" />}</div>;
  const days = Math.floor(d.coins / d.dailyCoins);

  return (
    <div className="screen mygroup">
      {!d.enabled ? (
        <section className="plan-free">
          <h2>Hozir bot barcha guruhlarda bepul 🎉</h2>
          <p className="muted">Botni guruhingizga qo'shing va admin qiling — o'yinlar darhol ishlaydi.</p>
          <button className="btn primary" onClick={() => openLink(d.addUrl)}>➕ Botni guruhga qo'shish</button>
        </section>
      ) : (
        <>
          <section className="trial-box">
            <h2>🎁 {d.trialDays} kun bepul sinov</h2>
            <p>Botni guruhingizga qo'shing va admin qiling — {d.trialDays} kun davomida barcha o'yinlar bepul. Sinov tugagach bot ishlashi uchun <b>kuniga {d.dailyCoins} tanga</b> yoki <b>oyiga {d.monthlyStars} ⭐ Stars</b> to'lashingiz kerak bo'ladi.</p>
            <button className="btn primary" onClick={() => openLink(d.addUrl)}>➕ Botni guruhga qo'shish ({d.trialDays} kun bepul)</button>
          </section>
          <h3>To'lov usullari</h3>
          <p className="muted">Sinov tugaganda yoki hozirning o'zida — ikkalasidan birini tanlang:</p>
          <div className="plans">
            <div className="plan">
              <span className="plan-ico" aria-hidden>⭐</span>
              <b>{d.monthlyStars} Stars</b><small>har oy · avtomatik yangilanadi</small>
              <button className="btn primary" disabled={busy} onClick={() => payStars()}>Stars bilan to'lash</button>
            </div>
            <div className="plan">
              <span className="plan-ico" aria-hidden><Coin size={30} /></span>
              <b>{d.dailyCoins} tanga</b><small>har kuni 00:00 da yechiladi</small>
              <button className="btn price" disabled={busy || d.coins < d.dailyCoins} onClick={() => payCoins()}>Tanga bilan yoqish</button>
            </div>
          </div>
          <p className="fine">Balansingiz: <b>{d.coins.toLocaleString('uz')}</b> tanga{d.coins >= d.dailyCoins ? ` — taxminan ${days} kunga yetadi` : ' — kunlik to\'lovga yetmaydi'}. Tanga tugasa bot guruhda to'xtaydi; qayta yoqish shu sahifada.</p>
          <ol className="steps">
            <li>«Botni guruhga qo'shish» tugmasi bilan botni guruhingizga qo'shing</li>
            <li>Botni guruhda <b>admin</b> qiling — o'yinlar ochiladi</li>
            <li>{d.trialDays} kunlik sinovdan keyin shu sahifada Stars yoki tanga bilan to'lang. To'lanmasa bot guruhda to'xtaydi va guruhda ikkala to'lov usuli ko'rsatiladi</li>
          </ol>
        </>
      )}
      {msg && <p className="toast" role="status">{msg}</p>}

      {d.licenses.length > 0 && (
        <section>
          <h3>Mening guruhlarim</h3>
          <ul className="list">
            {d.licenses.map((l) => (
              <li key={l.id} className="lic">
                <div className="lic-head">
                  <span className={l.active ? 'dot on' : 'dot'} aria-hidden />
                  <b className="grow">{l.group ? l.group.title : 'Guruhga ulanmagan'}</b>
                  <span className="chip-mini">{l.plan === 'stars' ? '⭐ Oylik' : '🪙 Kunlik'}</span>
                </div>
                <div className="lic-body">
                  {l.active
                    ? l.nextPayment
                      ? <p>Keyingi to'lov: <b>{dt(l.nextPayment)}</b>{l.plan === 'coins' ? ` · ${d.dailyCoins} tanga` : ` · ${d.monthlyStars} ⭐`}</p>
                      : <p>{dt(l.until!)} gacha faol, keyin to'xtaydi</p>
                    : <p className="muted">To'xtatilgan{l.plan === 'coins' ? ' (tanga yetmadi yoki kunlik to\'lov o\'chirilgan)' : ' (obuna muddati tugagan)'}</p>}
                </div>
                <div className="inline">
                  {l.addUrl && <button className="btn small primary" onClick={() => openLink(l.addUrl!)}>➕ Guruhga qo'shish</button>}
                  {l.plan === 'coins' && l.active && <button className="btn small ghost" disabled={busy} onClick={() => auto(l, !l.autoRenew)}>{l.autoRenew ? "⏹ Kunlik to'lovni to'xtatish" : "▶️ Kunlik to'lovni yoqish"}</button>}
                  {!l.active && d.enabled && (l.plan === 'coins'
                    ? <button className="btn small price" disabled={busy || d.coins < d.dailyCoins} onClick={() => payCoins(l.id)}>Qayta yoqish ({d.dailyCoins} tanga)</button>
                    : <button className="btn small primary" disabled={busy} onClick={() => payStars(l.id)}>Uzaytirish ({d.monthlyStars} ⭐)</button>)}
                  {l.group && l.active && <button className="btn small ghost" disabled={busy} onClick={() => unbind(l)}>Boshqa guruhga ko'chirish</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="fine">Stars obunasini Telegram sozlamalari → Stars bo'limida bekor qilishingiz mumkin.</p>
    </div>
  );
}
