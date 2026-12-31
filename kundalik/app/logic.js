// Sana, takrorlanish va mashq dasturi mantig'i. DOM ishlatilmaydi, shuning uchun node'da test qilinadi.
const Logic = (() => {
  const pad = n => String(n).padStart(2, '0');
  const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const make = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const shift = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
  const daysIn = (y, m) => new Date(y, m, 0).getDate();
  const weekday = k => (parse(k).getDay() + 6) % 7; // 0 = dushanba

  function plusYear(k) {
    const [y, m, d] = k.split('-').map(Number);
    return shift(make(y + 1, m, Math.min(d, daysIn(y + 1, m))), -1);
  }

  // n-takror. Oy 31-kunga ega bo'lmasa, oyning oxirgi kuni olinadi.
  function occurrence(at, repeat, n) {
    const a = new Date(at), d = new Date(at);
    if (repeat === 'day') d.setDate(a.getDate() + n);
    else if (repeat === 'week') d.setDate(a.getDate() + 7 * n);
    else {
      const months = a.getMonth() + (repeat === 'year' ? 12 * n : n);
      const y = a.getFullYear() + Math.floor(months / 12), m = months % 12;
      return new Date(y, m, Math.min(a.getDate(), daysIn(y, m + 1)), a.getHours(), a.getMinutes()).getTime();
    }
    return d.getTime();
  }
  const LONGEST = { day: 25 / 24, week: 7.05, month: 31.05, year: 366.05 };
  // `after` dan keyingi eng yaqin vaqt yoki null
  function next(at, repeat, after) {
    if (at > after) return at;
    if (!LONGEST[repeat]) return null;
    let n = Math.max(0, Math.floor((after - at) / 864e5 / LONGEST[repeat]) - 1);
    while (occurrence(at, repeat, n) <= after) n++;
    return occurrence(at, repeat, n);
  }

  const onDay = (ex, k) => k >= ex.from && k <= ex.to && ex.days.includes(weekday(k)) && !ex.skip.includes(k);
  const planned = (db, k) => db.exercises.filter(e => onDay(e, k));
  function score(db, k) {
    const list = planned(db, k), done = db.done[k] || [];
    return { all: list.length, ok: list.filter(e => done.includes(e.id)).length };
  }
  // Rejadagi hamma mashq bajarilgan ketma-ket kunlar. Dam olish kunlari uzmaydi, bugun hali uzmaydi.
  function streak(db, today) {
    if (!db.exercises.length) return 0;
    const first = db.exercises.reduce((a, e) => e.from < a ? e.from : a, today);
    let n = 0;
    for (let k = today; k >= first; k = shift(k, -1)) {
      const s = score(db, k);
      if (!s.all) continue;
      if (s.ok === s.all) n++;
      else if (k !== today) break;
    }
    return n;
  }

  const empty = () => ({ app: 'kundalik', version: 1, diary: {}, exercises: [], done: {}, reminders: [], trips: [], goals: [],
    settings: { pin: '', diaryOn: false, diaryAt: '21:00', exOn: false, exAt: '07:00' } });

  const isKey = k => typeof k === 'string' && /^\d{4}-\d\d-\d\d$/.test(k) && key(parse(k)) === k;
  const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const str = v => typeof v === 'string' ? v : '';
  const arr = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const day = v => isKey(v) ? v : '';
  let seq = 0;
  const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
  const id = v => /^[a-z0-9]{1,40}$/i.test(v) ? String(v) : uid();
  // Zaxira faylidan kelgan ma'lumotni xavfsiz shaklga keltiradi; begona fayl bo'lsa null
  function normalize(raw) {
    if (!raw || raw.app !== 'kundalik') return null;
    const db = empty(), s = obj(raw.settings);
    for (const [k, v] of Object.entries(obj(raw.diary))) if (isKey(k)) db.diary[k] = { text: str(v?.text), mood: [1, 2, 3, 4, 5].includes(v?.mood) ? v.mood : 0 };
    for (const [k, v] of Object.entries(obj(raw.done))) if (isKey(k) && Array.isArray(v)) db.done[k] = v.filter(x => typeof x === 'string');
    db.exercises = arr(raw.exercises).filter(e => isKey(e.from) && isKey(e.to)).map(e => ({ id: id(e.id), name: str(e.name), amount: str(e.amount), from: e.from, to: e.to,
      days: [0, 1, 2, 3, 4, 5, 6].filter(d => Array.isArray(e.days) && e.days.includes(d)), skip: Array.isArray(e.skip) ? e.skip.filter(isKey) : [] }));
    db.reminders = arr(raw.reminders).filter(r => isKey(r.date) && isTime(r.time)).map(r => ({ id: id(r.id), title: str(r.title), note: str(r.note), date: r.date, time: r.time,
      repeat: LONGEST[r.repeat] ? r.repeat : 'none', done: !!r.done }));
    const items = v => arr(v).map(i => ({ id: id(i.id), text: str(i.text), ok: !!i.ok }));
    db.trips = arr(raw.trips).map(t => ({ id: id(t.id), name: str(t.name), from: day(t.from), to: day(t.to), note: str(t.note), pack: items(t.pack),
      events: arr(t.events).map(e => ({ id: id(e.id), title: str(e.title), place: str(e.place), date: day(e.date), price: str(e.price), note: str(e.note), went: !!e.went })) }));
    db.goals = arr(raw.goals).map(g => ({ id: id(g.id), title: str(g.title), by: day(g.by), done: !!g.done, steps: items(g.steps) }));
    db.settings = { pin: /^\d{4}$/.test(s.pin) ? s.pin : '', diaryOn: !!s.diaryOn, diaryAt: isTime(s.diaryAt) ? s.diaryAt : '21:00', exOn: !!s.exOn, exAt: isTime(s.exAt) ? s.exAt : '07:00' };
    return db;
  }

  const at = (k, t) => { const d = parse(k), [h, m] = t.split(':').map(Number); d.setHours(h, m); return d.getTime(); };
  // Telefon signallariga beriladigan ro'yxat
  function alarms(db, now) {
    const out = [], today = key(new Date(now));
    for (const r of db.reminders) {
      const t = at(r.date, r.time);
      if (!r.done && next(t, r.repeat, now)) out.push({ id: r.id, title: r.title, body: r.note, at: t, repeat: r.repeat });
    }
    const s = db.settings;
    if (s.diaryOn) out.push({ id: 'diary', title: 'Kundalik', body: 'Bugun nimalar bo‘ldi? Yozib qo‘ying.', at: at(today, s.diaryAt), repeat: 'day' });
    if (s.exOn) out.push({ id: 'ex', title: 'Mashq vaqti', body: 'Bugungi mashqlarni bajarib, tasdiqlang.', at: at(today, s.exAt), repeat: 'day' });
    return out;
  }
  return { pad, key, parse, make, shift, daysIn, weekday, plusYear, next, onDay, planned, score, streak, empty, normalize, alarms, at, uid };
})();
if (typeof module !== 'undefined') module.exports = Logic;
