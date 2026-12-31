'use strict';
const L = Logic, N = window.Native; // Native faqat Android ilovasi ichida bor
const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const WD = ['Du', 'Se', 'Cho', 'Pa', 'Ju', 'Sha', 'Ya'];
const WDL = ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'];
const REPEAT = { none: 'Bir marta', day: 'Har kuni', week: 'Har hafta', month: 'Har oy', year: 'Har yili' };
const MOODS = ['Juda yomon', 'Yomon', 'O‘rtacha', 'Yaxshi', 'A’lo'];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => L.key(new Date());
const thisYear = () => new Date().getFullYear();
const human = (k, wd) => { const [y, m, d] = k.split('-').map(Number); return `${d} ${MONTHS[m - 1].toLowerCase()}${y !== thisYear() ? ' ' + y : ''}${wd ? ', ' + WDL[L.weekday(k)] : ''}`; };
const P = {
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
  gym: '<path d="M7 7v10M17 7v10M4 9v6M20 9v6M7 12h10"/>',
  bell: '<path d="M6 10a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20.5h4"/>',
  trip: '<path d="M12 21s7-6 7-11.5a7 7 0 0 0-14 0C5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  goal: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>',
  find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>',
  set: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  back: '<path d="m14 5-7 7 7 7"/>', fwd: '<path d="m10 5 7 7-7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', edit: '<path d="M5 19h3L19 8l-3-3L5 16z"/>', home: '<path d="m4 11 8-7 8 7v9H4z"/>',
  del: '<path d="M21 6H9l-6 6 6 6h12zM17 9.5l-5 5M12 9.5l5 5"/>',
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const face = i => `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8.5 9.5v.6M15.5 9.5v.6M8 ${[17, 16, 15, 14.5, 14][i]}q4 ${[-4, -2, 0, 2.5, 5][i]} 8 0"/></svg>`;

/* ---------- Saqlash ---------- */
let db, broken = false;
{
  let raw = null, failed = false;
  try { raw = N ? N.load() : localStorage.getItem('kundalik'); } catch { failed = true; }
  try { db = raw ? L.normalize(JSON.parse(raw)) : failed ? null : L.empty(); } catch { }
  if (!db) { db = L.empty(); broken = true; } // buzilgan faylning ustidan yozmaymiz
}
let timer = 0;
function flush() {
  if (!timer) return;
  clearTimeout(timer); timer = 0;
  if (broken) return;
  let ok = true;
  try { const s = JSON.stringify(db); if (N) ok = N.save(s); else localStorage.setItem('kundalik', s); } catch { ok = false; }
  if (!ok) toast('Saqlanmadi. Telefon xotirasida joy borligini tekshiring.');
}
function save() { clearTimeout(timer); timer = setTimeout(flush, 400); }
function sync() { try { N?.schedule(JSON.stringify(L.alarms(db, Date.now()))); } catch { } }
function commit() { hideToast(); save(); flush(); sync(); render(); }
addEventListener('pagehide', flush);

/* ---------- Xabar va qaytarish ---------- */
let toastTimer = 0, undo = null;
function hideToast() { $('#toast').hidden = true; undo = null; clearTimeout(toastTimer); }
function toast(msg, back) {
  undo = back || null;
  $('#toast').innerHTML = `<span>${esc(msg)}</span>${back ? '<button data-a="undo">Qaytarish</button>' : ''}`;
  $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, back ? 7000 : 3500);
}
function remove(msg, fn) { const old = JSON.stringify(db); fn(); commit(); toast(msg, () => { db = JSON.parse(old); commit(); }); }

/* ---------- Yo'nalish ---------- */
let stack = [{ v: 'home' }];
const cur = () => stack[stack.length - 1];
function go(s) { flush(); cur().top = scrollY; stack.push(s); render(); scrollTo(0, 0); }
function swap(s) { flush(); stack[stack.length - 1] = s; render(); }
// Android "orqaga" tugmasi ham shuni chaqiradi; false bo'lsa ilova yopiladi
function appBack() {
  if (!$('#lock').hidden) return false;
  if ($('#sheet').open) { $('#sheet').close(); return true; }
  if (stack.length < 2) return false;
  flush(); stack.pop(); render(); scrollTo(0, cur().top || 0); return true;
}

/* ---------- Ko'rinishlar ---------- */
const bar = (cls, crumbs, title, sub = '', right = '') => {
  document.body.className = cls;
  return `<header class="bar"><div class="path"><button class="icon" data-a="back" aria-label="Orqaga">${ic('back')}</button><span class="crumbs">${esc(crumbs)}</span>${right}<button class="icon" data-a="home" aria-label="Bosh sahifa">${ic('home')}</button></div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</header>`;
};
const yearStep = y => `<div class="row step"><button class="icon" data-a="year" data-n="${y - 1}" aria-label="Oldingi yil">${ic('back')}</button>${y}<button class="icon" data-a="year" data-n="${y + 1}" aria-label="Keyingi yil">${ic('fwd')}</button></div>`;
const addBtn = (a, t) => `<button class="main" data-a="${a}">${ic('plus')}${t}</button>`;
const check = (a, id, on, label) => `<button class="check" data-a="${a}" data-id="${id}" aria-pressed="${!!on}" aria-label="${esc(label)}">${ic('check')}</button>`;
const written = k => { const e = db.diary[k]; return !!e && (e.text.trim() || e.mood); };
const mark = (kind, k) => {
  if (kind === 'diary') return written(k) ? 'full' : '';
  const s = L.score(db, k); return !s.ok ? '' : s.ok === s.all ? 'full' : 'half';
};
function monthsGrid(kind, y, view) {
  const now = today();
  return `<div class="months">${MONTHS.map((name, i) => {
    const m = i + 1, n = L.daysIn(y, m), days = Array.from({ length: n }, (_, d) => L.make(y, m, d + 1));
    let text;
    if (kind === 'diary') { const c = days.filter(written).length; text = c ? `${c} kun yozilgan` : 'Bo‘sh'; }
    else { let all = 0, ok = 0; for (const k of days) { const s = L.score(db, k); all += s.all; ok += s.ok; } text = all ? `${ok} / ${all}` : 'Reja yo‘q'; }
    return `<button class="month ${now.startsWith(`${y}-${L.pad(m)}`) ? 'now' : ''}" data-a="go" data-v="${view}" data-y="${y}" data-m="${m}"><b>${name}</b><span class="dots">${'<i class="e"></i>'.repeat(L.weekday(days[0]))}${days.map(k => `<i class="${mark(kind, k)}"></i>`).join('')}</span><span class="small">${text}</span></button>`;
  }).join('')}</div>`;
}
function daysGrid(kind, y, m, view) {
  const now = today();
  return `<div class="cal">${WD.map(w => `<span>${w}</span>`).join('')}${'<span></span>'.repeat(L.weekday(L.make(y, m, 1)))}${Array.from({ length: L.daysIn(y, m) }, (_, i) => {
    const k = L.make(y, m, i + 1), s = kind === 'ex' ? L.score(db, k) : null, on = mark(kind, k) === 'full';
    return `<button class="${on ? 'full' : ''} ${k === now ? 'now' : ''}" data-a="go" data-v="${view}" data-k="${k}" aria-label="${human(k)}${on ? ', to‘ldirilgan' : ''}">${i + 1}${s?.all ? `<small>${s.ok}/${s.all}</small>` : ''}</button>`;
  }).join('')}</div>`;
}
const monthNav = (y, m) => {
  const p = m === 1 ? [y - 1, 12] : [y, m - 1], n = m === 12 ? [y + 1, 1] : [y, m + 1];
  const b = (a, dir) => `<button class="plain row" data-a="month" data-y="${a[0]}" data-m="${a[1]}">${dir < 0 ? ic('back') : ''}${MONTHS[a[1] - 1]}${dir > 0 ? ic('fwd') : ''}</button>`;
  return `<div class="row">${b(p, -1)}<span class="grow"></span>${b(n, 1)}</div>`;
};
const dayNav = k => `<div class="row"><button class="plain row" data-a="day" data-k="${L.shift(k, -1)}">${ic('back')}${human(L.shift(k, -1))}</button><span class="grow"></span><button class="plain row" data-a="day" data-k="${L.shift(k, 1)}">${human(L.shift(k, 1))}${ic('fwd')}</button></div>`;
const crumbs = (root, k) => { const [y, m] = k.split('-').map(Number); return `${root} / ${y} / ${MONTHS[m - 1]}`; };
const remTime = r => r.done ? null : L.next(L.at(r.date, r.time), r.repeat, Date.now());
const clock = t => { const d = new Date(t); return `${L.pad(d.getHours())}:${L.pad(d.getMinutes())}`; };
const when = t => { const k = L.key(new Date(t)), n = today(); return `${k === n ? 'Bugun' : k === L.shift(n, 1) ? 'Ertaga' : human(k, true)}, ${clock(t)}`; };
const find = (list, id) => list.find(x => x.id === id);

const V = {
  home() {
    document.body.className = '';
    const k = today(), s = L.score(db, k), soon = db.reminders.map(r => ({ r, t: remTime(r) })).filter(x => x.t).sort((a, b) => a.t - b.t), y = thisYear();
    const wrote = Object.keys(db.diary).filter(d => d.startsWith(y + '-') && written(d)).length, str = L.streak(db, k);
    const goalsOpen = db.goals.filter(g => !g.done).length;
    const folders = [
      ['kun', 'book', 'Kundalik', wrote ? `Bu yil ${wrote} kun yozilgan` : 'Yil, oy va kunlar bo‘yicha', 'diary'],
      ['mash', 'gym', 'Mashqlar', str ? `Ketma-ket ${str} kun bajarildi` : db.exercises.length ? `Dasturda ${db.exercises.length} ta mashq` : 'Bir yillik dasturingizni tuzing', 'ex'],
      ['esl', 'bell', 'Eslatmalar', soon.length ? `${soon.length} ta kutilmoqda` : 'Sana va vaqtga eslatma qo‘ying', 'rem'],
      ['say', 'trip', 'Sayohat', db.trips.length ? `${db.trips.length} ta papka` : 'Boradigan joylar va voqealar', 'trips'],
      ['maq', 'goal', 'Maqsadlar', goalsOpen ? `${goalsOpen} ta maqsad yo‘lda` : 'Yillik maqsadlar va qadamlar', 'goals'],
    ];
    return `<header class="top"><div class="grow"><h1>${human(k).replace(/ \d{4}$/, '')}</h1><p class="soft">${WDL[L.weekday(k)]}, ${y}-yil</p></div><button class="icon" data-a="go" data-v="search" aria-label="Qidirish">${ic('find')}</button><button class="icon" data-a="go" data-v="settings" aria-label="Sozlamalar">${ic('set')}</button></header>
    <section class="today" aria-label="Bugun">
      <button class="kun" data-a="go" data-v="dday" data-k="${k}">${ic('book')}<span class="grow">${written(k) ? 'Bugungi kun yozildi' : 'Bugungi kunni yozish'}</span></button>
      <button class="mash" data-a="go" data-v="exday" data-k="${k}">${ic('gym')}<span class="grow">${s.all ? s.ok === s.all ? 'Bugungi mashqlar bajarildi' : `Mashqlar: ${s.all} tadan ${s.ok} tasi bajarildi` : 'Bugunga mashq rejalanmagan'}</span></button>
      ${soon[0] ? `<button class="esl" data-a="go" data-v="rem">${ic('bell')}<span class="grow">${esc(soon[0].r.title)}<br><span class="soft small">${when(soon[0].t)}</span></span></button>` : ''}
    </section>
    <nav class="drawer">${folders.map(([c, i, t, d, v], n) => `<button class="folder ${c}" style="--tab:${[4, 36, 67, 20, 52][n]}%" data-a="go" data-v="${v}">${ic(i)}<span><b>${t}</b>${d}</span></button>`).join('')}</nav>`;
  },
  diary({ y = thisYear() }) { return bar('kun', 'Kundalik', 'Kundalik') + `<div class="body">${yearStep(y)}${monthsGrid('diary', y, 'dmonth')}</div>`; },
  dmonth({ y, m }) { return bar('kun', `Kundalik / ${y}`, MONTHS[m - 1]) + `<div class="body">${daysGrid('diary', y, m, 'dday')}${monthNav(y, m)}</div>`; },
  dday({ k }) {
    const e = db.diary[k] || { text: '', mood: 0 };
    const rem = db.reminders.filter(r => r.date === k);
    return bar('kun', crumbs('Kundalik', k), human(k, true)) + `<div class="body">
      <div class="moods" role="group" aria-label="Kayfiyat">${MOODS.map((t, i) => `<button data-a="mood" data-n="${i + 1}" aria-pressed="${e.mood === i + 1}" aria-label="${t}">${face(i)}</button>`).join('')}</div>
      ${rem.map(r => `<p class="row esl"><span style="color:var(--text)">${ic('bell')}</span>${r.time} ${esc(r.title)}</p>`).join('')}
      <textarea class="page" id="diary" aria-label="Kundalik matni" placeholder="Bugun nimalar bo‘ldi?">${esc(e.text)}</textarea>${dayNav(k)}</div>`;
  },
  ex({ y = thisYear() }) {
    let all = 0, ok = 0; const now = today();
    for (let k = `${y}-01-01`; k <= now && k <= `${y}-12-31`; k = L.shift(k, 1)) { const s = L.score(db, k); all += s.all; ok += s.ok; }
    return bar('mash', 'Mashqlar', 'Mashqlar') + `<div class="body">
      ${db.exercises.length ? `<div class="stats"><div><b>${L.streak(db, now)}</b>kun ketma-ket</div><div><b>${all ? Math.round(ok / all * 100) : 0}%</b>${y}-yilda bajarildi</div></div>` : '<p>Mashqni bir marta kiriting va hafta kunlarini belgilang. U tanlangan kunlarga bir yil davomida o‘zi qo‘yiladi.</p>'}
      ${addBtn('exnew', 'Mashq qo‘shish')}${db.exercises.length ? `<button class="plain" data-a="go" data-v="explan">Butun dasturni ko‘rish (${db.exercises.length})</button>` : ''}
      ${yearStep(y)}${monthsGrid('ex', y, 'exmonth')}</div>`;
  },
  exmonth({ y, m }) { return bar('mash', `Mashqlar / ${y}`, MONTHS[m - 1]) + `<div class="body">${daysGrid('ex', y, m, 'exday')}${monthNav(y, m)}</div>`; },
  exday({ k }) {
    const list = L.planned(db, k), done = db.done[k] || [], s = L.score(db, k), future = k > today();
    return bar('mash', crumbs('Mashqlar', k), human(k, true), s.all ? s.ok === s.all ? 'Hammasi bajarildi. Barakalla!' : `${s.all} tadan ${s.ok} tasi bajarildi` : '') + `<div class="body">
      ${list.map(e => { const on = done.includes(e.id); return `<article class="card"><button class="head" data-a="exedit" data-id="${e.id}"><h2>${esc(e.name)}</h2><span class="soft">${esc(e.amount || 'Tahrirlash')}</span></button>
        ${future ? '<span class="soft small">Shu kun kelganda tasdiqlaysiz</span>' : `<button class="ok" data-a="exdone" data-id="${e.id}" aria-pressed="${on}">${on ? ic('check') + 'Bajarildi' : 'Bajardim'}</button>`}</article>`; }).join('') || '<p class="empty">Bu kunga mashq yo‘q. Dam olish kuni bo‘lsa, shunday qoldiring.</p>'}
      ${addBtn('exnew', 'Mashq qo‘shish')}${dayNav(k)}</div>`;
  },
  explan() {
    return bar('mash', 'Mashqlar', 'Butun dastur') + `<div class="body">${db.exercises.map(e => `<button class="card" data-a="exedit" data-id="${e.id}"><h2>${esc(e.name)}</h2><span>${esc(e.amount)}</span><span class="soft small">${e.from === e.to ? human(e.from, true) : `${e.days.length === 7 ? 'Har kuni' : e.days.map(d => WD[d]).join(', ')}<br>${human(e.from)} – ${human(e.to)}`}</span></button>`).join('') || '<p class="empty">Dastur hali bo‘sh.</p>'}${addBtn('exnew', 'Mashq qo‘shish')}</div>`;
  },
  rem() {
    const now = Date.now(), list = db.reminders.map(r => ({ r, t: remTime(r) }));
    const row = ({ r, t }) => `<div class="item ${r.done ? 'done' : ''}">${r.repeat === 'none' ? check('remdone', r.id, r.done, 'Bajarildi: ' + r.title) : `<span class="icon" style="color:var(--text)">${ic('bell')}</span>`}<button class="txt" data-a="remedit" data-id="${r.id}"><b>${esc(r.title)}</b><br><span class="small">${when(t || L.at(r.date, r.time))}${r.repeat !== 'none' ? ', ' + REPEAT[r.repeat].toLowerCase() : ''}</span>${r.note ? `<br><span class="soft small">${esc(r.note)}</span>` : ''}</button></div>`;
    const sec = (t, l) => l.length ? `<section><h2>${t}</h2>${l.map(row).join('')}</section>` : '';
    const late = list.filter(x => !x.r.done && !x.t), soon = list.filter(x => x.t).sort((a, b) => a.t - b.t), done = list.filter(x => x.r.done);
    return bar('esl', 'Eslatmalar', 'Eslatmalar') + `<div class="body">
      ${N && !N.canNotify() ? '<div class="card"><p>Bildirishnomalar o‘chirilgan, eslatmalar kelmaydi.</p><button class="ok" data-a="allow">Bildirishnomani yoqish</button></div>' : ''}
      ${addBtn('remnew', 'Eslatma qo‘shish')}${sec('Vaqti o‘tgan', late)}${sec('Kutilmoqda', soon)}${sec('Bajarilgan', done)}
      ${list.length ? '' : '<p class="empty">Tug‘ilgan kun, to‘lov yoki uchrashuvni yozing. Telefon belgilangan vaqtda xabar beradi.</p>'}</div>`;
  },
  trips() {
    return bar('say', 'Sayohat', 'Sayohat') + `<div class="body">${db.trips.map(t => `<button class="card" data-a="go" data-v="trip" data-id="${t.id}"><h2>${esc(t.name)}</h2><span>${tripDates(t)}</span><span class="soft small">${t.events.length ? `${t.events.length} ta voqea, ${t.events.filter(e => e.went).length} tasiga borildi` : 'Voqea yozilmagan'}</span></button>`).join('') || '<p class="empty">Har bir shahar yoki safar uchun papka oching: masalan, Samarqand. Ichiga borishingiz mumkin bo‘lgan voqealarni yozasiz.</p>'}${addBtn('tripnew', 'Papka ochish')}</div>`;
  },
  trip({ id }) {
    const t = find(db.trips, id); if (!t) return null;
    const ev = [...t.events].sort((a, b) => a.went - b.went || (a.date || '9').localeCompare(b.date || '9'));
    return bar('say', 'Sayohat', t.name, tripDates(t), `<button class="icon" data-a="tripedit" aria-label="Papkani tahrirlash">${ic('edit')}</button>`) + `<div class="body">
      ${t.note ? `<p style="white-space:pre-wrap">${esc(t.note)}</p>` : ''}
      <h2>Borishim mumkin bo‘lgan voqealar</h2>
      ${ev.map(e => `<article class="card"><button class="head" data-a="evedit" data-id="${e.id}"><h2>${esc(e.title)}</h2>${[e.date && human(e.date, true), e.place, e.price && 'Narxi: ' + e.price].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('<br>')}${e.note ? `<br><span class="soft small">${esc(e.note)}</span>` : ''}</button><button class="ok" data-a="went" data-id="${e.id}" aria-pressed="${e.went}">${e.went ? ic('check') + 'Bordim' : 'Bordim deb belgilash'}</button>${e.date && e.date >= today() && !e.went ? `<button class="plain" data-a="evrem" data-id="${e.id}">Eslatma qo‘yish</button>` : ''}</article>`).join('') || '<p class="soft">Konsert, festival, muzey yoki uchrashuv: nimaga borgingiz kelsa, yozing.</p>'}
      ${addBtn('evnew', 'Voqea qo‘shish')}
      <h2>Olinadigan narsalar</h2>${checklist(t.pack)}</div>`;
  },
  goals() {
    return bar('maq', 'Maqsadlar', 'Maqsadlar') + `<div class="body">${[...db.goals].sort((a, b) => a.done - b.done).map(g => { const n = g.steps.filter(s => s.ok).length; return `<button class="card" data-a="go" data-v="goal" data-id="${g.id}"><h2>${esc(g.title)}</h2><span class="soft small">${g.done ? 'Erishildi' : g.by ? human(g.by) + 'gacha' : 'Muddatsiz'}${g.steps.length ? `, ${g.steps.length} qadamdan ${n} tasi` : ''}</span><span class="meter"><i style="width:${g.done ? 100 : g.steps.length ? n / g.steps.length * 100 : 0}%"></i></span></button>`; }).join('') || '<p class="empty">Bu yil nimaga erishmoqchisiz? Maqsadni yozing va kichik qadamlarga bo‘ling.</p>'}${addBtn('goalnew', 'Maqsad qo‘shish')}</div>`;
  },
  goal({ id }) {
    const g = find(db.goals, id); if (!g) return null;
    return bar('maq', 'Maqsadlar', g.title, g.by ? human(g.by) + 'gacha' : '', `<button class="icon" data-a="goaledit" aria-label="Maqsadni tahrirlash">${ic('edit')}</button>`) + `<div class="body"><h2>Qadamlar</h2>${checklist(g.steps)}<button class="ok" data-a="goaldone" aria-pressed="${g.done}">${g.done ? ic('check') + 'Maqsadga erishildi' : 'Maqsadga erishdim'}</button></div>`;
  },
  search({ q = '' }) { return bar('', 'Qidirish', 'Qidirish').replace('class="bar"', 'class="bar" style="--on:var(--bg)"') + `<div class="body"><input id="q" type="search" value="${esc(q)}" placeholder="So‘z yozing" aria-label="Qidiruv so‘zi"><div id="found">${results(q)}</div></div>`; },
  settings() {
    const s = db.settings;
    return bar('', 'Sozlamalar', 'Sozlamalar').replace('class="bar"', 'class="bar" style="--on:var(--bg)"') + `<div class="body">
      <section><h2>Kunlik eslatish</h2>
      <div class="sw"><input type="checkbox" id="diaryOn" ${s.diaryOn ? 'checked' : ''}><label class="grow" for="diaryOn">Kundalik yozish</label><input type="time" id="diaryAt" value="${s.diaryAt}" aria-label="Kundalik vaqti"></div>
      <div class="sw"><input type="checkbox" id="exOn" ${s.exOn ? 'checked' : ''}><label class="grow" for="exOn">Mashq qilish</label><input type="time" id="exAt" value="${s.exAt}" aria-label="Mashq vaqti"></div></section>
      <section><h2>PIN-kod</h2><p class="soft small">Ilova ochilganda 4 raqam so‘raydi. Uni unutsangiz, tiklab bo‘lmaydi.</p><button class="plain" data-a="${s.pin ? 'pinoff' : 'pinon'}">${s.pin ? 'PIN-kodni o‘chirish' : 'PIN-kod o‘rnatish'}</button></section>
      <section><h2>Zaxira nusxa</h2><p class="soft small">Yozuvlar shu telefonda saqlanadi, telefoningizda Google zaxirasi yoqilgan bo‘lsa, unga ham tushadi. Telefon almashsa yoki ilova o‘chsa yo‘qolmasligi uchun oyda bir marta nusxa oling. Nusxa PIN bilan himoyalanmaydi.</p><button class="plain" data-a="backup">Nusxani saqlash</button><br><button class="plain" data-a="restore">Nusxadan tiklash</button></section></div>`;
  },
};
const tripDates = t => t.from ? human(t.from) + (t.to && t.to !== t.from ? ' – ' + human(t.to) : '') : 'Sana belgilanmagan';
const checklist = l => `<div>${l.map(i => `<div class="item ${i.ok ? 'done' : ''}">${check('itok', i.id, i.ok, i.text)}<span class="txt">${esc(i.text)}</span><button class="icon" data-a="itdel" data-id="${i.id}" aria-label="O‘chirish: ${esc(i.text)}">${ic('del')}</button></div>`).join('')}<form id="itadd" class="row" style="margin-top:12px"><input id="ittext" aria-label="Yangi band" placeholder="Yangi band" autocomplete="off"><button class="plain">Qo‘shish</button></form></div>`;
const items = () => { const c = cur(); return c.v === 'trip' ? find(db.trips, c.id).pack : find(db.goals, c.id).steps; };
function results(q) {
  const norm = s => String(s).toLowerCase().replace(/[‘’ʻʼ`´']/g, "'"), n = norm(q.trim()); if (!n) return '<p class="soft">Kundalik, mashq, eslatma, sayohat va maqsadlar ichidan qidiradi.</p>';
  const out = [], has = (...a) => a.some(x => norm(x).includes(n));
  const add = (cls, icon, t, sub, data) => out.push(`<div class="item ${cls}"><span class="icon" style="color:var(--text)">${ic(icon)}</span><button class="txt" data-a="go" ${data}><b>${esc(t)}</b><br><span class="soft small">${esc(sub)}</span></button></div>`);
  for (const k of Object.keys(db.diary).sort().reverse()) { const x = db.diary[k].text; if (has(x)) { const i = Math.max(0, norm(x).indexOf(n) - 30); add('kun', 'book', human(k), (i ? '…' : '') + x.slice(i, i + 110), `data-v="dday" data-k="${k}"`); } }
  for (const e of db.exercises) if (has(e.name, e.amount)) add('mash', 'gym', e.name, e.amount, 'data-v="explan"');
  for (const r of db.reminders) if (has(r.title, r.note)) add('esl', 'bell', r.title, human(r.date), 'data-v="rem"');
  for (const t of db.trips) { const e = t.events.filter(e => has(e.title, e.place, e.note)); if (e.length || has(t.name, t.note, ...t.pack.map(p => p.text))) add('say', 'trip', t.name, e.map(x => x.title).join(', '), `data-v="trip" data-id="${t.id}"`); }
  for (const g of db.goals) if (has(g.title, ...g.steps.map(s => s.text))) add('maq', 'goal', g.title, 'Maqsad', `data-v="goal" data-id="${g.id}"`);
  return out.slice(0, 100).join('') || '<p>Hech narsa topilmadi. Boshqa so‘z bilan urinib ko‘ring.</p>';
}
function render() {
  const html = V[cur().v](cur());
  if (html == null) { stack.pop(); return render(); }
  $('#view').innerHTML = html;
  const c = getComputedStyle(document.body);
  try { N?.barColor(c.getPropertyValue(document.body.className ? '--c' : cur().v === 'home' ? '--bg' : '--ink').trim()); } catch { }
}

/* ---------- Oynalar (formalar) ---------- */
let sheetSubmit = null, sheetActs = {};
function sheet(title, fields, submitText, onSubmit, acts = {}) {
  sheetSubmit = onSubmit; sheetActs = acts;
  $('#sheet').innerHTML = `<form class="sheet" novalidate><h2>${esc(title)}</h2>${fields}<p class="err" id="err" role="alert" hidden></p>${submitText ? `<button class="main">${submitText}</button>` : ''}${Object.keys(acts).map(t => `<button type="button" class="plain" data-sheet="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" class="plain" data-sheet="">Yopish</button></form>`;
  if (!$('#sheet').open) $('#sheet').showModal();
}
const fld = (name, label, value = '', attrs = '') => `<label class="f">${label}<input name="${name}" value="${esc(value)}" autocomplete="off" ${attrs}></label>`;
const area = (name, label, value = '') => `<label class="f">${label}<textarea name="${name}">${esc(value)}</textarea></label>`;
$('#sheet').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target), d = Object.fromEntries([...f].map(([k, v]) => [k, String(v).trim()])); d.days = f.getAll('days').map(Number);
  const err = sheetSubmit(d);
  if (err) { $('#err').textContent = err; $('#err').hidden = false; $('#err').scrollIntoView({ block: 'nearest' }); return; }
  $('#sheet').close(); commit();
});
$('#sheet').addEventListener('click', e => {
  if (e.target === $('#sheet')) return $('#sheet').close();
  const b = e.target.closest('[data-sheet]'); if (!b) return;
  $('#sheet').close(); sheetActs[b.dataset.sheet]?.();
});
$('#sheet').addEventListener('change', e => { if (e.target.name === 'mode') $('#span').hidden = e.target.value === 'one'; });

function exForm(e) {
  const k = cur().k || today(), n = e || { name: '', amount: '', from: k, to: L.plusYear(k), days: [0, 1, 2, 3, 4, 5, 6] }, one = !!e && e.from === e.to;
  const acts = {};
  if (e) {
    if (cur().k && !one) {
      acts['Faqat shu kundan olib tashlash'] = () => remove('Shu kundan olib tashlandi', () => find(db.exercises, e.id).skip.push(k));
      if (k > e.from) acts['Shu kundan boshlab to‘xtatish'] = () => remove('Mashq to‘xtatildi', () => { find(db.exercises, e.id).to = L.shift(k, -1); });
    }
    acts['Butunlay o‘chirish'] = () => remove('Mashq o‘chirildi', () => { db.exercises = db.exercises.filter(x => x.id !== e.id); });
  }
  sheet(e ? 'Mashqni tahrirlash' : 'Yangi mashq', `${fld('name', 'Mashq nomi', n.name, 'placeholder="Masalan: turnikda tortilish"')}${fld('amount', 'Miqdori', n.amount, 'placeholder="Masalan: 3 × 10 marta"')}
    <div class="chips"><label><input type="radio" name="mode" value="many" ${one ? '' : 'checked'}><span>Hafta kunlari bo‘yicha</span></label><label><input type="radio" name="mode" value="one" ${one ? 'checked' : ''}><span>Faqat bir kun</span></label></div>
    ${fld('from', 'Boshlanish sanasi', n.from, 'type="date"')}
    <div id="span" ${one ? 'hidden' : ''}>${fld('to', 'Tugash sanasi', one ? L.plusYear(n.from) : n.to, 'type="date"')}<div class="chips" style="margin-top:14px" role="group" aria-label="Hafta kunlari">${WD.map((w, i) => `<label><input type="checkbox" name="days" value="${i}" ${one || n.days.includes(i) ? 'checked' : ''} aria-label="${WDL[i]}"><span>${w}</span></label>`).join('')}</div></div>`,
    'Saqlash', d => {
      if (!d.name) return 'Mashq nomini yozing.';
      if (!d.from) return 'Boshlanish sanasini tanlang.';
      const single = d.mode === 'one';
      if (!single && !d.days.length) return 'Kamida bitta hafta kunini tanlang.';
      if (!single && (!d.to || d.to < d.from)) return 'Tugash sanasi boshlanishidan keyin bo‘lsin.';
      const v = { name: d.name, amount: d.amount, from: d.from, to: single ? d.from : d.to, days: single ? [0, 1, 2, 3, 4, 5, 6] : d.days };
      const old = e && find(db.exercises, e.id);
      if (old) Object.assign(old, v); else db.exercises.push({ id: L.uid(), skip: [], ...v });
    }, acts);
}
function remForm(r, pre = {}) {
  const soon = new Date(Date.now() + 36e5), n = r || { title: '', note: '', date: L.key(soon), time: L.pad(soon.getHours()) + ':00', repeat: 'none', ...pre };
  sheet(r ? 'Eslatmani tahrirlash' : 'Yangi eslatma', `${fld('title', 'Nimani eslatay?', n.title)}<div class="two">${fld('date', 'Sana', n.date, 'type="date"')}${fld('time', 'Vaqt', n.time, 'type="time"')}</div>
    <label class="f">Takrorlash<select name="repeat">${Object.entries(REPEAT).map(([k, t]) => `<option value="${k}" ${n.repeat === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${area('note', 'Izoh', n.note)}`, 'Saqlash', d => {
    if (!d.title) return 'Nimani eslatish kerakligini yozing.';
    if (!d.date || !d.time) return 'Sana va vaqtni tanlang.';
    if (!L.next(L.at(d.date, d.time), d.repeat, Date.now())) return 'Bu vaqt o‘tib ketgan. Keyingi vaqtni tanlang.';
    const v = { title: d.title, note: d.note, date: d.date, time: d.time, repeat: d.repeat, done: false }, old = r && find(db.reminders, r.id);
    if (old) Object.assign(old, v); else db.reminders.push({ id: L.uid(), ...v });
    N?.askNotify();
  }, r ? { 'O‘chirish': () => remove('Eslatma o‘chirildi', () => { db.reminders = db.reminders.filter(x => x.id !== r.id); }) } : {});
}
function tripForm(t) {
  const n = t || { name: '', from: '', to: '', note: '' };
  sheet(t ? 'Papkani tahrirlash' : 'Yangi sayohat papkasi', `${fld('name', 'Nomi', n.name, 'placeholder="Masalan: Samarqand"')}<div class="two">${fld('from', 'Ketish', n.from, 'type="date"')}${fld('to', 'Qaytish', n.to, 'type="date"')}</div>${area('note', 'Izoh', n.note)}`, 'Saqlash', d => {
    if (!d.name) return 'Papka nomini yozing.';
    if (d.to && (!d.from || d.to < d.from)) return 'Qaytish sanasi ketishdan keyin bo‘lsin.';
    const v = { name: d.name, from: d.from, to: d.to, note: d.note };
    if (t) Object.assign(find(db.trips, t.id), v); else db.trips.push({ id: L.uid(), ...v, events: [], pack: [] });
  }, t ? { 'Papkani o‘chirish': () => remove('Papka o‘chirildi', () => { db.trips = db.trips.filter(x => x.id !== t.id); }) } : {});
}
function evForm(e) {
  const tid = cur().id, n = e || { title: '', place: '', date: '', price: '', note: '' };
  sheet(e ? 'Voqeani tahrirlash' : 'Yangi voqea', `${fld('title', 'Voqea nomi', n.title, 'placeholder="Masalan: Sharq taronalari"')}${fld('place', 'Joyi', n.place)}<div class="two">${fld('date', 'Sana', n.date, 'type="date"')}${fld('price', 'Narxi', n.price)}</div>${area('note', 'Izoh', n.note)}`, 'Saqlash', d => {
    if (!d.title) return 'Voqea nomini yozing.';
    const t = find(db.trips, tid), v = { title: d.title, place: d.place, date: d.date, price: d.price, note: d.note };
    if (e) Object.assign(find(t.events, e.id), v); else t.events.push({ id: L.uid(), ...v, went: false });
  }, e ? { 'O‘chirish': () => remove('Voqea o‘chirildi', () => { const t = find(db.trips, tid); t.events = t.events.filter(x => x.id !== e.id); }) } : {});
}
function goalForm(g) {
  const n = g || { title: '', by: `${thisYear()}-12-31` };
  sheet(g ? 'Maqsadni tahrirlash' : 'Yangi maqsad', fld('title', 'Maqsad', n.title, 'placeholder="Masalan: 24 ta kitob o‘qish"') + fld('by', 'Qachongacha', n.by, 'type="date"'), 'Saqlash', d => {
    if (!d.title) return 'Maqsadni yozing.';
    if (g) Object.assign(find(db.goals, g.id), { title: d.title, by: d.by }); else db.goals.push({ id: L.uid(), title: d.title, by: d.by, done: false, steps: [] });
  }, g ? { 'O‘chirish': () => remove('Maqsad o‘chirildi', () => { db.goals = db.goals.filter(x => x.id !== g.id); }) } : {});
}

/* ---------- Zaxira ---------- */
function restored(text) { // Android fayl tanlagandan keyin ham shuni chaqiradi
  let d = null; try { d = L.normalize(JSON.parse(text)); } catch { }
  if (!d) return toast('Bu Kundalik zaxira fayli emas. Boshqa faylni tanlang.');
  d.settings.pin = db.settings.pin;
  sheet('Nusxadan tiklash', `<p>Faylda ${Object.keys(d.diary).length} kunlik yozuv, ${d.exercises.length} ta mashq, ${d.reminders.length} ta eslatma va ${d.trips.length} ta sayohat bor. Ilovadagi hozirgi yozuvlar shu nusxa bilan almashtiriladi.</p>`, 'Almashtirish', () => { broken = false; db = d; setTimeout(() => toast('Nusxa tiklandi')); });
}
function backup() {
  const text = JSON.stringify({ ...db, settings: { ...db.settings, pin: '' } }), name = `kundalik-${today()}.json`;
  if (N) return N.exportFile(name, text);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
}
function restore() {
  if (N) return N.importFile();
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => i.files[0] && restored(await i.files[0].text()); i.click();
}

/* ---------- PIN ---------- */
let typed = '', left = 0;
function drawLock(msg = 'PIN-kodni kiriting') {
  $('#lock').hidden = false; $('#view').inert = true;
  $('#lock').innerHTML = `<h1>Kundalik</h1><p role="status">${msg}</p><div class="pins">${[0, 1, 2, 3].map(i => `<i class="${i < typed.length ? 'on' : ''}"></i>`).join('')}</div><div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'x'].map(x => x === '' ? '<span></span>' : `<button data-pin="${x}" aria-label="${x === 'x' ? 'O‘chirish' : x}">${x === 'x' ? ic('del') : x}</button>`).join('')}</div>`;
}
$('#lock').addEventListener('click', e => {
  const b = e.target.closest('[data-pin]'); if (!b) return;
  typed = b.dataset.pin === 'x' ? typed.slice(0, -1) : typed + b.dataset.pin;
  if (typed.length < 4) return drawLock();
  const ok = typed === db.settings.pin; typed = '';
  if (ok) { $('#lock').hidden = true; $('#view').inert = false; } else drawLock('PIN noto‘g‘ri. Qayta kiriting.');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { left = Date.now(); return flush(); }
  sync();
  if (db.settings.pin && Date.now() - left > 30000 && $('#lock').hidden) { $('#sheet').close(); typed = ''; drawLock(); }
  if (!['dday', 'search', 'settings'].includes(cur().v) && !document.activeElement?.matches('input,textarea')) render(); // yarim tundan keyin "bugun" yangilansin
});

/* ---------- Bosishlar ---------- */
const A = {
  back: () => appBack(), home: () => { flush(); stack = [{ v: 'home' }]; render(); scrollTo(0, 0); }, undo: () => { const u = undo; hideToast(); u?.(); },
  go: d => go({ v: d.v, ...(d.k && { k: d.k }), ...(d.id && { id: d.id }), ...(d.m && { y: +d.y, m: +d.m }) }),
  year: d => swap({ ...cur(), y: +d.n }), month: d => swap({ ...cur(), y: +d.y, m: +d.m }), day: d => { swap({ ...cur(), k: d.k }); scrollTo(0, 0); },
  mood: d => { const k = cur().k, e = db.diary[k] ||= { text: '', mood: 0 }; e.mood = e.mood === +d.n ? 0 : +d.n; save(); document.querySelectorAll('.moods button').forEach((b, i) => b.setAttribute('aria-pressed', e.mood === i + 1)); },
  exnew: () => exForm(), exedit: d => exForm(find(db.exercises, d.id)),
  exdone: d => {
    const k = cur().k, l = db.done[k] ||= [], i = l.indexOf(d.id); i < 0 ? l.push(d.id) : l.splice(i, 1); if (!l.length) delete db.done[k];
    commit(); if (i < 0) { document.querySelector(`.ok[data-id="${d.id}"]`).classList.add('pop'); try { N?.buzz(); } catch { } }
  },
  remnew: () => remForm(), remedit: d => remForm(find(db.reminders, d.id)), remdone: d => { const r = find(db.reminders, d.id); r.done = !r.done; commit(); }, allow: () => N.openNotifySettings(),
  tripnew: () => tripForm(), tripedit: () => tripForm(find(db.trips, cur().id)), evnew: () => evForm(), evedit: d => evForm(find(find(db.trips, cur().id).events, d.id)),
  went: d => { const e = find(find(db.trips, cur().id).events, d.id); e.went = !e.went; commit(); },
  evrem: d => { const e = find(find(db.trips, cur().id).events, d.id), eve = L.shift(e.date, -1); remForm(null, { title: e.title, note: e.place, date: L.at(eve, '18:00') > Date.now() ? eve : e.date, time: '18:00' }); },
  itok: d => { const i = find(items(), d.id); i.ok = !i.ok; commit(); }, itdel: d => remove('Band o‘chirildi', () => { const l = items(); l.splice(l.findIndex(x => x.id === d.id), 1); }),
  goalnew: () => goalForm(), goaledit: () => goalForm(find(db.goals, cur().id)), goaldone: () => { const g = find(db.goals, cur().id); g.done = !g.done; commit(); },
  backup, restore,
  pinon: () => sheet('PIN-kod o‘rnatish', fld('a', 'Yangi 4 raqam', '', 'type="password" inputmode="numeric" maxlength="4"') + fld('b', 'Yana bir marta', '', 'type="password" inputmode="numeric" maxlength="4"'), 'O‘rnatish', d => { if (!/^\d{4}$/.test(d.a)) return '4 ta raqam kiriting.'; if (d.a !== d.b) return 'Ikki PIN bir xil emas.'; db.settings.pin = d.a; }),
  pinoff: () => { db.settings.pin = ''; commit(); toast('PIN-kod o‘chirildi'); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset); });
$('#view').addEventListener('input', e => {
  if (e.target.id === 'diary') { const k = cur().k; hideToast(); (db.diary[k] ||= { text: '', mood: 0 }).text = e.target.value; if (!written(k)) delete db.diary[k]; save(); }
  if (e.target.id === 'q') { cur().q = e.target.value; $('#found').innerHTML = results(e.target.value); }
});
$('#view').addEventListener('change', e => {
  const s = db.settings, t = e.target; if (!(t.id in s)) return;
  if (t.type === 'checkbox') { s[t.id] = t.checked; if (t.checked) N?.askNotify(); } else if (t.value) s[t.id] = t.value;
  save(); flush(); sync();
});
$('#view').addEventListener('submit', e => {
  e.preventDefault(); const t = $('#ittext').value.trim(); if (!t) return;
  items().push({ id: L.uid(), text: t, ok: false }); commit(); $('#ittext').focus();
});

render(); sync();
if (db.settings.pin) drawLock();
if (broken) sheet('Yozuvlar ochilmadi', '<p>Saqlangan fayl o‘qilmadi. Zaxira nusxangiz bo‘lsa, undan tiklang. Eski fayl o‘zgartirilmaydi, shu sababli tiklamaguncha yangi yozuvlar saqlanmaydi.</p>', '', () => { }, { 'Nusxadan tiklash': restore });
