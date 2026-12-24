import { useEffect, useState } from 'react';
import type { GameDef } from '@bilimdon/shared';
import { api } from '../lib/api';
import { haptic, openLink } from '../lib/telegram';
import type { Overlay } from '../App';

type Filter = 'all' | 'fav' | 'quiz' | 'board' | 'group';
const CATS: Record<GameDef['category'], string> = { intellect: 'Intellektual', board: '2 kishilik duel', arcade: 'Arkada' };
const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';

export function Games({ favorites, open }: { favorites: string[]; open: (o: Overlay) => void }) {
  const [games, setGames] = useState<GameDef[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [favs, setFavs] = useState(favorites);
  const [hint, setHint] = useState<GameDef | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const joinByCode = async () => {
    const c = code.replace(/\D/g, '');
    if (c.length !== 6) return setCodeErr("6 xonali kodni to'liq kiriting");
    setCodeBusy(true); setCodeErr('');
    try {
      const s = await api<{ id: string; gameSlug: string }>('/api/sessions/join-code', { method: 'POST', body: { code: c } });
      haptic.success();
      setCodeOpen(false); setCode('');
      open({ kind: 'session', sessionId: s.id, gameSlug: s.gameSlug });
    } catch (e) {
      haptic.error();
      setCodeErr((e as Error).message);
    } finally { setCodeBusy(false); }
  };
  useEffect(() => { api<GameDef[]>('/api/games').then(setGames).catch(() => {}); }, []);

  const toggleFav = async (slug: string) => {
    haptic.tap();
    const r = await api<{ favoriteGames: string[] }>(`/api/games/${slug}/favorite`, { method: 'POST' }).catch(() => null);
    if (r) setFavs(r.favoriteGames);
  };
  const play = (g: GameDef) => {
    if (g.slug === 'soz') return open({ kind: 'daily' });
    if (g.slug === 'bolta') return open({ kind: 'bolta' });
    if (g.surface === 'miniapp') return open({ kind: 'duel', gameSlug: g.slug });
    setHint(g);
  };
  const list = games.filter((g) => filter === 'all' || (filter === 'fav' ? favs.includes(g.slug) : filter === 'quiz' ? g.isQuiz : filter === 'board' ? g.category === 'board' : g.surface !== 'miniapp'));

  return (
    <div className="screen">
      <h1 className="page-title">O'yinlar</h1>
      <div className="chips" role="tablist">
        {([['all', 'Barchasi'], ['fav', 'Sevimli'], ['quiz', 'Quizlar'], ['board', 'Duellar'], ['group', 'Guruhda']] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? 'chip on' : 'chip'} onClick={() => setFilter(id)}>{l}</button>
        ))}
      </div>
      {(filter === 'all' || filter === 'board') && (
        <button className="code-join" onClick={() => { haptic.tap(); setCodeErr(''); setCodeOpen(true); }}>
          <span aria-hidden>🔢</span>
          <span><b>Kod bilan qo'shilish</b><span className="muted">Do'stingiz aytgan 6 xonali kodni kiriting</span></span>
        </button>
      )}
      <div className="ggrid">
        {list.map((g) => (
          <div key={g.slug} className={`gcard ${g.status}`}>
            <button className="play" onClick={() => play(g)} aria-label={`${g.title}: ${g.description}`}>
              <span className="icon" aria-hidden>{g.emoji}</span>
              <span className="gtitle">{g.title}</span>
              <span className="muted">{CATS[g.category]}</span>
              <span className="where">{g.slug === 'bolta' || g.slug === 'soz' ? "▶ Shu yerda" : g.surface === 'chat' ? `👥 /${g.commands[0]}` : '⚔️ Duel'}</span>
            </button>
            <button className={favs.includes(g.slug) ? 'star on' : 'star'} aria-label={favs.includes(g.slug) ? 'Sevimlilardan olish' : "Sevimlilarga qo'shish"} onClick={() => toggleFav(g.slug)}>★</button>
          </div>
        ))}
      </div>
      {!list.length && <p className="empty">{filter === 'fav' ? "Sevimli o'yin yo'q. Kartadagi ★ ni bosing." : "Bu bo'limda o'yin yo'q."}</p>}
      {codeOpen && (
        <div className="sheet" role="dialog" aria-label="Kod bilan qo'shilish" onClick={() => setCodeOpen(false)}>
          <form className="sheet-body" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void joinByCode(); }}>
            <h2>🔢 Kod bilan qo'shilish</h2>
            <p className="muted">Do'stingiz duel ochganda ekranida 6 xonali kod chiqadi. Shu kodni kiriting.</p>
            <input className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus placeholder="000 000"
              aria-label="6 xonali kod" value={code} onChange={(e) => { setCodeErr(''); setCode(e.target.value.replace(/[^\d ]/g, '')); }} />
            {codeErr && <p className="error" role="alert">{codeErr}</p>}
            <button className="btn primary wide" disabled={codeBusy}>{codeBusy ? 'Tekshirilmoqda…' : "Qo'shilish"}</button>
            <button type="button" className="btn ghost wide" onClick={() => setCodeOpen(false)}>Yopish</button>
          </form>
        </div>
      )}
      {hint && (
        <div className="sheet" role="dialog" aria-label={hint.title} onClick={() => setHint(null)}>
          <div className="sheet-body" onClick={(e) => e.stopPropagation()}>
            <h2>{hint.emoji} {hint.title}</h2>
            <p>{hint.description}</p>
            <ol className="steps">
              <li>Botni guruhga qo'shing.</li>
              <li>Guruhda <b>/{hint.commands[0]}</b> deb yozing.</li>
              {hint.slug === 'soztop' ? <>
                <li>Boshlovchi «👁 So'zni ko'rish» ni bosadi va so'zni aytmasdan tushuntiradi.</li>
                <li>Qolganlar javobni chatga yozadi. Topgan keyingi boshlovchi bo'ladi.</li>
              </> : hint.slug === 'zanjir' ? <>
                <li>«➕ Qo'shilaman» ni bosing, keyin navbatingizda oxirgi harfga so'z yozing.</li>
                <li>Vaqtida javob bermagan chiqib ketadi, oxirgi qolgan g'olib.</li>
              </> : <>
                <li>Savol ostidagi 4 variantdan birini bosing — vaqt tugagach kim topgani ko'rinadi.</li>
                <li>10 raunddan keyin 🥇🥈🥉 e'lon qilinadi, ballar reytingga qo'shiladi.</li>
              </>}
            </ol>
            <button className="btn primary wide" onClick={() => openLink(`https://t.me/${BOT}?startgroup=play`)}>Botni guruhga qo'shish</button>
            <button className="btn ghost wide" onClick={() => setHint(null)}>Yopish</button>
          </div>
        </div>
      )}
    </div>
  );
}
