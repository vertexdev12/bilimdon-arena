import { useState } from 'react';
import { api, type Me } from '../lib/api';
import { haptic, openLink } from '../lib/telegram';

/** Majburiy obuna ekrani. Tekshiruv serverda getChatMember orqali. */
export function SubscriptionGate({ missing, onPass }: { missing: Me['subscription']['missing']; onPass: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const check = async () => {
    setBusy(true);
    const r = await api<Me['subscription']>('/api/subscription/check', { method: 'POST' }).catch(() => null);
    setBusy(false);
    if (r?.ok) { haptic.success(); onPass(); } else { haptic.error(); setMsg('Hali barcha kanallarga obuna bo\'lmadingiz.'); }
  };
  return (
    <div className="gate">
      <h1>O'ynashdan oldin</h1>
      <p>Quyidagi {missing.length === 1 ? 'kanalga' : 'kanallarga'} obuna bo'ling, so'ng tekshirish tugmasini bosing.</p>
      {missing.map((c) => (
        <button key={c.chatId} className="btn ghost wide" onClick={() => c.url && openLink(c.url)}>{c.title} kanaliga o'tish</button>
      ))}
      <button className="btn primary wide" disabled={busy} onClick={check}>{busy ? 'Tekshirilmoqda…' : 'Obunani tekshirish'}</button>
      {msg && <p className="error" role="alert">{msg}</p>}
    </div>
  );
}
