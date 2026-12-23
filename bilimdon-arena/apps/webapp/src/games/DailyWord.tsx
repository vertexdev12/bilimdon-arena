import { useEffect, useState } from 'react';
import { splitUzLetters } from '@bilimdon/shared';
import { api, type DailyWord as DW } from '../lib/api';
import { haptic } from '../lib/telegram';

const KEYS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ["o'", "g'", 'z', 'x', 'v', 'b', 'n', 'm', 'sh', 'ch'],
];

export function DailyWord() {
  const [d, setD] = useState<DW | null>(null);
  const [cur, setCur] = useState<string[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { api<DW>('/api/daily/word').then(setD).catch((e) => setErr(e.message)); }, []);
  if (!d) return <p className="muted">{err || 'Yuklanmoqda…'}</p>;

  const done = d.solved || d.rows.length >= d.maxTries;
  const used = new Map<string, string>();
  d.rows.forEach((r) => splitUzLetters(r.guess).forEach((l, i) => {
    const m = r.marks[i]!; const prev = used.get(l);
    if (prev !== 'correct' && !(prev === 'present' && m === 'absent')) used.set(l, m);
  }));

  const submit = async () => {
    if (cur.length !== 5) return setErr('5 ta harf kiriting');
    try { const r = await api<DW>('/api/daily/word/guess', { method: 'POST', body: { guess: cur.join('') } }); setD(r); setCur([]); setErr(''); r.solved ? haptic.success() : haptic.tap(); }
    catch (e) { haptic.error(); setErr((e as Error).message); }
  };
  const hint = async () => {
    try { const r = await api<DW>('/api/daily/word/hint', { method: 'POST' }); setD(r); haptic.success(); setErr(''); }
    catch (e) { haptic.error(); setErr((e as Error).message); }
  };
  const hints = d.hints ?? [];
  const press = (k: string) => { if (done) return; haptic.select(); setErr(''); setCur((c) => (c.length < 5 ? [...c, k] : c)); };

  const grid = Array.from({ length: d.maxTries }, (_, i) => {
    const row = d.rows[i];
    if (row) return splitUzLetters(row.guess).map((l, j) => ({ l, m: row.marks[j] }));
    if (i === d.rows.length && !done) return Array.from({ length: 5 }, (_, j) => ({ l: cur[j] ?? '', m: undefined }));
    return Array.from({ length: 5 }, () => ({ l: '', m: undefined }));
  });

  return (
    <div className="wordle">
      <p className="lede">O'zbek alifbosida o', g', sh, ch bitta harf hisoblanadi.</p>
      {!done && (
        <div className="hint-bar">
          <span className="hint-slots" aria-label="Ochilgan harflar">
            {Array.from({ length: 5 }, (_, i) => <span key={i} className={hints.some((h) => h.pos === i) ? 'on' : ''}>{(hints.find((h) => h.pos === i)?.letter ?? '·').toUpperCase()}</span>)}
          </span>
          <button className="btn small ghost" disabled={!d.hintsLeft || !d.hintItems} onClick={hint}
            title="Har ochilgan harf uchun 10 ball kam beriladi">
            💡 Harf ochish {d.hintItems ? `(${d.hintItems})` : "— do'konda"}
          </button>
        </div>
      )}
      <div className="wgrid" role="grid" aria-label="Taxminlar">
        {grid.map((row, i) => <div className="wrow" role="row" key={i}>{row.map((c, j) => <span role="gridcell" key={j} className={`wcell ${c.m ?? (c.l ? 'filled' : '')}`}>{c.l.toUpperCase()}</span>)}</div>)}
      </div>
      {done ? (
        <div className="result">
          <h2>{d.solved ? 'Topdingiz!' : 'Bugun chiqmadi'}</h2>
          <p>So'z: <b>{d.answer?.toUpperCase()}</b>. Ertaga yangi so'z.</p>
        </div>
      ) : (
        <div className="kb">
          {KEYS.map((r, i) => <div className="krow" key={i}>{r.map((k) => <button key={k} className={`key ${used.get(k) ?? ''}`} onClick={() => press(k)}>{k.toUpperCase()}</button>)}</div>)}
          <div className="krow">
            <button className="key wide" onClick={() => setCur((c) => c.slice(0, -1))}>O'chirish</button>
            <button className="key wide enter" onClick={submit}>Tekshirish</button>
          </div>
        </div>
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}
