import { useEffect, useState } from 'react';
import { api, type LbRow } from '../lib/api';
import { Emblem } from '../components/Emblem';

export function Board({ rows, unit = 'ball' }: { rows: LbRow[]; unit?: string }) {
  if (!rows.length) return <p className="empty">Hali hech kim ball to'plamagan. Birinchi bo'ling.</p>;
  return (
    <ol className="board">
      {rows.map((r) => (
        <li key={r.id} className={r.rank <= 3 ? `top top${r.rank}` : ''}>
          <span className="rank">{r.rank}</span>{r.frame && <Emblem level={r.rank} frame={r.frame} size={26} />}<span className="grow">{r.name}{r.badge && <span className="badge-mark"> {r.badge}</span>}</span><b>{r.score}</b><small>{unit}</small>
        </li>
      ))}
    </ol>
  );
}

const TABS = [
  { id: 'global', label: 'Umumiy (barcha vaqt)', q: 'scope=global' },
  { id: 'weekly', label: 'Haftalik', q: 'scope=weekly' },
  { id: 'chess', label: 'Shaxmat', q: 'scope=game&game=shaxmat' },
  { id: 'quiz', label: 'Viktorina', q: 'scope=game&game=quiz' },
  { id: 'xo', label: 'X-O', q: 'scope=game&game=xo' },
  { id: 'bolta', label: 'Bolta rekordi', q: 'scope=game_best&game=bolta', unit: 'ochko' },
  { id: 'flags', label: 'Bayroq', q: 'scope=game&game=bayroq' },
  { id: 'math', label: 'Matematika', q: 'scope=game&game=matematika' },
];

export function Leaderboard() {
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS[0]!);
  const [rows, setRows] = useState<LbRow[]>([]);
  useEffect(() => { api<{ rows: LbRow[] }>(`/api/leaderboard?${tab.q}`).then((r) => setRows(r.rows)).catch(() => setRows([])); }, [tab]);
  return (
    <div className="screen">
      <h1 className="page-title">Reyting</h1>
      <div className="chips" role="tablist">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={t.id === tab.id} className={t.id === tab.id ? 'chip on' : 'chip'} onClick={() => setTab(t)}>{t.label}</button>)}
      </div>
      <Board rows={rows} unit={'unit' in tab ? tab.unit : 'ball'} />
    </div>
  );
}
