import { haptic } from '../lib/telegram';

export type Tab = 'home' | 'games' | 'groups' | 'rating' | 'shop';
const ITEMS: { id: Tab; label: string; d: string }[] = [
  { id: 'home', label: 'Asosiy', d: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z' },
  { id: 'games', label: "O'yinlar", d: 'M7 8h10a4 4 0 014 4v2a3 3 0 01-5 2l-1-1H9l-1 1a3 3 0 01-5-2v-2a4 4 0 014-4zm1 3v3m-1.5-1.5h3M16 12.5h.01M18 14h.01' },
  { id: 'groups', label: 'Guruhlar', d: 'M9 11a3 3 0 100-6 3 3 0 000 6zm7 0a2.5 2.5 0 100-5M3 19c0-3 3-5 6-5s6 2 6 5m2-5c2 0 4 1.5 4 4' },
  { id: 'rating', label: 'Reyting', d: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4a3 3 0 003 4m10-4h3a3 3 0 01-3 4' },
  { id: 'shop', label: "Do'kon", d: 'M5 8h14l-1 12H6zM9 8a3 3 0 016 0' },
];

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="bottom-nav" aria-label="Asosiy bo'limlar">
      {ITEMS.map((it) => (
        <button key={it.id} className={tab === it.id ? 'active' : ''} aria-current={tab === it.id ? 'page' : undefined}
          onClick={() => { haptic.select(); onChange(it.id); }}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={it.d} /></svg>
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
