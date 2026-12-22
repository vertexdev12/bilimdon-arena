import { useEffect, useState } from 'react';
import { api, type LbRow } from '../lib/api';
import { openLink } from '../lib/telegram';
import { Board } from './Leaderboard';

const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';

interface MyGroup { id: number; title: string; myRank: number; myPoints: number; rows: LbRow[] }

export function Groups() {
  const [rows, setRows] = useState<LbRow[]>([]);
  const [period, setPeriod] = useState('');
  const [mine, setMine] = useState<MyGroup[]>([]);
  useEffect(() => {
    api<{ rows: LbRow[]; period: string }>('/api/leaderboard?scope=group_league').then((r) => { setRows(r.rows); setPeriod(r.period); }).catch(() => {});
    api<{ groups: MyGroup[] }>('/api/groups/mine').then((r) => setMine(r.groups)).catch(() => {});
  }, []);
  return (
    <div className="screen">
      {mine.length > 0 && (
        <>
          <h1 className="page-title">Guruhlarim</h1>
          <p className="lede">Har bir guruhda o'ynalgan barcha o'yinlar bo'yicha reyting.</p>
          {mine.map((g) => (
            <section key={g.id} className="group-card">
              <h3>{g.title}</h3>
              <p className="muted">Siz: <b>{g.myRank}</b>-o'rin · {g.myPoints} ball</p>
              <Board rows={g.rows} />
            </section>
          ))}
        </>
      )}
      <h1 className="page-title">Guruhlar ligasi</h1>
      <p className="lede">Guruhingiz a'zolari o'yinlarda yig'gan har bir ball guruh hisobiga qo'shiladi. Hafta dushanba kuni yangilanadi{period ? ` (hozir ${period})` : ''}.</p>
      <Board rows={rows} />
      <section className="how">
        <h3>Guruhingizni ligaga qo'shing</h3>
        <ol className="steps">
          <li>Botni guruhga qo'shing.</li>
          <li>Chatda <b>/quiz</b>, <b>/bayroq</b> yoki <b>/soz</b> yozing.</li>
          <li><b>/reyting</b> — guruhning umumiy reytingi, <b>/liga</b> — guruhlar jadvali.</li>
        </ol>
        <button className="btn primary wide" onClick={() => openLink(`https://t.me/${BOT}?startgroup=play`)}>Botni guruhga qo'shish</button>
      </section>
    </div>
  );
}
