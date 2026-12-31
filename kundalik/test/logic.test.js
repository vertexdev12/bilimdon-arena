const test = require('node:test'), eq = require('node:assert').deepStrictEqual, L = require('../app/logic.js');
const T = (...a) => new Date(...a).getTime();
const ex = o => ({ id: 'a', name: 'x', amount: '', from: '2027-01-01', to: '2027-12-31', days: [0, 1, 2, 3, 4, 5, 6], skip: [], ...o });

test('sanalar', () => {
  eq(L.shift('2026-12-31', 1), '2027-01-01');
  eq(L.daysIn(2028, 2), 29);
  eq(L.weekday('2027-01-01'), 4);
  eq(L.plusYear('2027-01-01'), '2027-12-31');
  eq(L.plusYear('2028-02-29'), '2029-02-27');
});
test('takrorlash', () => {
  const a = T(2027, 0, 31, 9, 30);
  eq(L.next(a, 'none', a), null);
  eq(L.next(a, 'none', a - 1), a);
  eq(L.next(a, 'day', a), T(2027, 1, 1, 9, 30));
  eq(L.next(a, 'week', a + 1), T(2027, 1, 7, 9, 30));
  eq(L.next(a, 'month', a), T(2027, 1, 28, 9, 30));
  eq(L.next(a, 'month', T(2027, 1, 28, 9, 30)), T(2027, 2, 31, 9, 30));
  eq(L.next(T(2028, 1, 29, 8), 'year', T(2028, 1, 29, 8)), T(2029, 1, 28, 8));
  eq(L.next(a, 'day', T(2037, 0, 1, 9, 30)), T(2037, 0, 2, 9, 30));
});
test('mashq dasturi va ketma-ketlik', () => {
  const db = L.empty();
  db.exercises = [ex({ days: [0, 2, 4] })]; // du, chor, juma
  eq(L.score(db, '2027-01-01'), { all: 1, ok: 0 });
  eq(L.score(db, '2027-01-02'), { all: 0, ok: 0 });
  db.done = { '2027-01-01': ['a'], '2027-01-04': ['a'] };
  eq(L.streak(db, '2027-01-06'), 2);
  eq(L.streak(db, '2027-01-07'), 0);
  db.exercises[0].skip.push('2027-01-06');
  eq(L.streak(db, '2027-01-07'), 2);
});
test('zaxira tekshiriladi', () => {
  eq(L.normalize({ foo: 1 }), null);
  eq(L.normalize(null), null);
  const db = L.normalize({ app: 'kundalik', diary: { '2027-01-01': { text: 'salom', mood: 9 }, '<b>': { text: 'x' } },
    trips: [{ id: '"><img>', name: 'Xiva', events: [null, { title: 't', date: 'xx' }] }], reminders: [{ date: '2027-13-45', time: '09:00' }], settings: { pin: 'abcd' } });
  eq(db.diary, { '2027-01-01': { text: 'salom', mood: 0 } });
  eq(/^[a-z0-9]+$/.test(db.trips[0].id), true);
  eq(db.trips[0].events[0].date, '');
  eq(db.reminders, []); eq(db.settings.pin, '');
  eq(L.normalize(JSON.parse(JSON.stringify(db))), db);
});
test('signallar', () => {
  const db = L.empty(), now = T(2027, 0, 5, 12);
  const r = { id: 'r', title: 't', note: '', date: '2027-01-04', time: '10:00', repeat: 'none', done: false };
  db.reminders = [r]; eq(L.alarms(db, now).length, 0);
  r.repeat = 'week'; eq(L.alarms(db, now).length, 1);
  r.done = true; db.settings.exOn = true; eq(L.alarms(db, now).map(x => x.id), ['ex']);
});
