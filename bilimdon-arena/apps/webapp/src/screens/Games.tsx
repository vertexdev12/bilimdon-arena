import { useEffect, useState } from 'react';
import type { GameDef } from '@bilimdon/shared';
import { api } from '../lib/api';
import { haptic, openLink } from '../lib/telegram';
import type { Overlay } from '../App';

type Filter = 'all' | 'fav' | 'quiz';
const CATS: Record<GameDef['category'], string> = { intellect: 'Intellektual', board: 'Duel (2 kishi)', arcade: 'Arkada' };
const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';

export function Games({ favorites, open }: { favorites: string[]; open: (o: Overlay) => void }) {
  const [games, setGames] = useState<GameDef[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [favs, setFavs] = useState(favorites);
  const [hint, setHint] = useState<GameDef | null>(null);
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
  const list = games.filter((g) => filter === 'all' || (filter === 'fav' ? favs.includes(g.slug) : g.isQuiz));

  return (
    <div className="screen">
      <h1 className="page-title">O'yinlar</h1>
      <div className="chips" role="tablist">
        {([['all', 'Barchasi'], ['fav', 'Sevimli'], ['quiz', 'Quizlar']] as const).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? 'chip on' : 'chip'} onClick={() => setFilter(id)}>{l}</button>
        ))}
      </div>
      {(Object.keys(CATS) as GameDef['category'][]).map((cat) => {
        const items = list.filter((g) => g.category === cat);
        if (!items.length) return null;
        return (
          <section key={cat}>
            <h3>{CATS[cat]}</h3>
            <ul className="list">
              {items.map((g) => (
                <li key={g.slug} className={`row game ${g.status}`}>
                  <button className="game-main" onClick={() => play(g)}>
                    <span className="emoji">{g.emoji}</span>
                    <span className="grow">
                      <span className="gtitle">{g.title}</span>
                      <span className="muted">{g.description}</span>
                      <span className="where">{g.slug === 'bolta' ? "Shu yerda o'ynash" : g.surface === 'chat' ? `Guruhda: /${g.commands[0]}` : g.surface === 'hybrid' ? `Guruhda /${g.commands[0]} yoki shu yerda` : `Duel: /${g.commands[0]} yoki shu yerda`}</span>
                    </span>
                  </button>
                  <button className={favs.includes(g.slug) ? 'star on' : 'star'} aria-label={favs.includes(g.slug) ? 'Sevimlilardan olish' : "Sevimlilarga qo'shish"} onClick={() => toggleFav(g.slug)}>★</button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {hint && (
        <div className="sheet" role="dialog" aria-label={hint.title} onClick={() => setHint(null)}>
          <div className="sheet-body" onClick={(e) => e.stopPropagation()}>
            <h2>{hint.emoji} {hint.title}</h2>
            <p>{hint.description}</p>
            <ol className="steps">
              <li>Botni guruhga qo'shing.</li>
              <li>Guruhda <b>/{hint.commands[0]}</b> deb yozing.</li>
              <li>Savol ostidagi 4 variantdan birini bosing — vaqt tugagach kim topgani ko'rinadi.</li>
              <li>10 raunddan keyin 🥇🥈🥉 e'lon qilinadi, ballar reytingga qo'shiladi.</li>
            </ol>
            <button className="btn primary wide" onClick={() => openLink(`https://t.me/${BOT}?startgroup=play`)}>Botni guruhga qo'shish</button>
            <button className="btn ghost wide" onClick={() => setHint(null)}>Yopish</button>
          </div>
        </div>
      )}
    </div>
  );
}
