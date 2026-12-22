/** O'yin yakuni: natijaga qarab animatsiya (g'alaba / mag'lubiyat / durang) va ikki tugma. */
import { useEffect } from 'react';
import { haptic } from '../lib/telegram';

export type Outcome = 'win' | 'lose' | 'draw' | 'watch';

const REASON: Record<string, string> = {
  normal: '', timeout: 'Vaqt tugadi', resign: "Taslim bo'ldi", draw_agreed: 'Kelishilgan durang', abandoned: "O'yin tashlab ketildi",
};
const HEAD: Record<Outcome, [string, string]> = {
  win: ['♔', "G'alaba!"], lose: ['♚', "Mag'lubiyat"], draw: ['🤝', 'Durang'], watch: ['🏁', "O'yin tugadi"],
};

export interface GameOverProps {
  outcome: Outcome;
  /** "Mat", "Vaqt tugadi" va hokazo */
  detail?: string;
  reason?: string;
  winnerName?: string | null;
  onGames: () => void;
  onNew?: () => void;
}

export function GameOver({ outcome, detail, reason, winnerName, onGames, onNew }: GameOverProps) {
  useEffect(() => { outcome === 'win' ? haptic.success() : outcome === 'lose' ? haptic.error() : haptic.tap(); }, [outcome]);
  const [icon, title] = HEAD[outcome];
  const sub = [detail, reason ? REASON[reason] ?? '' : '', outcome === 'watch' && winnerName ? `G'olib: ${winnerName}` : ''].filter(Boolean).join(' · ');
  return (
    <div className={`gameover ${outcome}`} role="dialog" aria-label={title}>
      {outcome === 'win' && (
        <div className="burst" aria-hidden>
          {Array.from({ length: 18 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 20}deg`, ['--d' as string]: `${(i % 3) * 60}ms` }} />)}
        </div>
      )}
      <div className="go-card">
        <div className="go-icon" aria-hidden>{icon}</div>
        <h2>{title}</h2>
        {sub && <p className="muted">{sub}</p>}
        <div className="go-actions">
          {onNew && <button className="btn primary wide" onClick={onNew}>♟ Yangi o'yin</button>}
          <button className="btn ghost wide" onClick={onGames}>🎮 O'yinlar sahifasi</button>
        </div>
      </div>
    </div>
  );
}
