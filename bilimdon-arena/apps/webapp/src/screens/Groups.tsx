import { useEffect, useState } from 'react';
import { api, type LbRow } from '../lib/api';
import { openLink } from '../lib/telegram';
import { Board } from './Leaderboard';

const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';

export function Groups() {
  const [rows, setRows] = useState<LbRow[]>([]);
  const [period, setPeriod] = useState('');
  useEffect(() => { api<{ rows: LbRow[]; period: string }>('/api/leaderboard?scope=group_league').then((r) => { setRows(r.rows); setPeriod(r.period); }).catch(() => {}); }, []);
  return (
    <div className="screen">
      <h1 className="page-title">Guruhlar ligasi</h1>
      <p className="lede">Guruhingiz a'zolari o'yinlarda yig'gan har bir ball guruh hisobiga qo'shiladi. Hafta dushanba kuni yangilanadi{period ? ` (hozir ${period})` : ''}.</p>
      <Board rows={rows} />
      <section className="how">
        <h3>Guruhingizni ligaga qo'shing</h3>
        <ol className="steps">
          <li>Botni guruhga qo'shing.</li>
          <li>Chatda <b>/quiz</b>, <b>/bayroq</b> yoki <b>/soz</b> yozing.</li>
          <li><b>/reyting</b> — haftaning eng aqlli a'zolari, <b>/liga</b> — guruhlar jadvali.</li>
        </ol>
        <button className="btn primary wide" onClick={() => openLink(`https://t.me/${BOT}?startgroup=play`)}>Botni guruhga qo'shish</button>
      </section>
    </div>
  );
}
