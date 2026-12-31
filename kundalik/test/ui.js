// Ilovani brauzerda telefon o'lchamida sinaydi: node test/ui.js [rasmlar papkasi]
const { chromium } = require('playwright'), assert = require('assert'), path = require('path');
const out = process.argv[2], url = 'file://' + path.resolve(__dirname, '../app/index.html');
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await ctx.addInitScript(() => { // Android ko'prigining o'rniga
    window.Native = { load: () => localStorage.getItem('f'), save: s => (localStorage.setItem('f', s), true), schedule: s => { window.alarms = JSON.parse(s); }, canNotify: () => true, askNotify() { window.asked = 1; }, buzz() { }, barColor(c) { window.barC = c; }, exportFile: (n, t) => { window.exp = t; }, importFile() { } };
  });
  await p.clock.install({ time: new Date(2027, 0, 6, 10, 0) });
  await p.goto(url);
  const tap = t => p.getByRole('button', { name: t }).first().click();
  const shot = async n => { assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'gorizontal toshish: ' + n); if (out) await p.screenshot({ path: `${out}/${n}.png` }); };
  const f = (n, v) => p.fill(`#sheet [name=${n}]`, v), ok = () => p.click('#sheet .main'), has = t => p.getByText(t).first().waitFor({ timeout: 2000 });
  await shot('home-empty');
  // Kundalik / Yanvar / 1
  await p.click('.folder.kun'); await tap(/^Yanvar/); await tap(/^1 yanvar/);
  await p.fill('#diary', 'Yangi yil keldi! <b>Oila</b> bilan nishonladik.\nErtaga mashqni boshlayman.'); await tap('Yaxshi'); await shot('diary-day');
  await p.evaluate(() => appBack()); await shot('diary-month'); await p.evaluate(() => appBack()); await has('2027'); await has('1 kun yozilgan'); await shot('diary-year');
  await p.reload(); await p.click('.folder.kun'); await has('1 kun yozilgan');
  // Mashqlar
  await tap('Bosh sahifa'); await p.click('.folder.mash'); await tap('Mashq qo‘shish'); await ok(); await has('Mashq nomini yozing.');
  await f('name', 'Turnikda tortilish'); await f('amount', '3 × 10 marta'); await f('from', '2027-01-01'); await shot('ex-form'); await ok();
  await tap('Mashq qo‘shish'); await f('name', 'Yugurish'); await f('amount', '3 km'); await f('from', '2027-01-04'); for (const i of [1, 3, 5, 6]) await p.uncheck(`[name=days][value="${i}"]`, { force: true }); await ok();
  await tap(/^Yanvar/); await tap(/^5 yanvar/); await tap('Bajardim'); await tap(/^6 yanvar/); await tap('Bajardim'); await has('2 tadan 1 tasi'); await shot('ex-day'); await tap('Bajardim'); await has('Hammasi bajarildi');
  await tap(/^7 yanvar/); await has('Shu kun kelganda'); await tap('Orqaga'); await shot('ex-month'); await tap('Orqaga'); await has('kun ketma-ket'); assert.equal(await p.textContent('.stats b'), '2'); await shot('ex-year');
  await tap(/^Yanvar/); await tap(/^4 yanvar/); await tap(/Yugurish/); await tap('Faqat shu kundan olib tashlash'); assert.equal(await p.locator('.card').count(), 1); await tap('Qaytarish'); assert.equal(await p.locator('.card').count(), 2);
  // Eslatmalar
  await tap('Bosh sahifa'); await p.click('.folder.esl'); await tap('Eslatma qo‘shish'); await f('title', 'Onamning tug‘ilgan kuni'); await f('date', '2027-01-05'); await ok(); await has('Bu vaqt o‘tib ketgan');
  await f('date', '2027-01-07'); await f('time', '09:00'); await p.selectOption('[name=repeat]', 'year'); await ok(); await has('Ertaga, 09:00');
  const al = await p.evaluate(() => window.alarms); assert.equal(al.length, 1); assert.equal(al[0].at, new Date(2027, 0, 7, 9).getTime()); assert.equal(al[0].repeat, 'year'); assert(await p.evaluate(() => window.asked)); await shot('rem');
  // Sayohat
  await tap('Bosh sahifa'); await p.click('.folder.say'); await tap('Papka ochish'); await f('name', 'Samarqand'); await f('from', '2027-08-24'); await f('to', '2027-08-30'); await ok(); await tap(/Samarqand/);
  await tap('Voqea qo‘shish'); await f('title', 'Sharq taronalari festivali'); await f('place', 'Registon maydoni'); await f('date', '2027-08-26'); await ok();
  await p.fill('#ittext', 'Pasport'); await p.keyboard.press('Enter'); await has('Pasport'); await tap('Pasport'); await shot('trip');
  await tap('Eslatma qo‘yish'); assert.equal(await p.inputValue('[name=date]'), '2027-08-25'); await ok(); assert.equal(await p.evaluate(() => window.alarms.length), 2);
  await tap('Bordim deb belgilash'); await has(/^Bordim$/);
  // Maqsad
  await tap('Bosh sahifa'); await p.click('.folder.maq'); await tap('Maqsad qo‘shish'); await f('title', '24 ta kitob o‘qish'); await ok(); await tap(/24 ta kitob/); await p.fill('#ittext', '1-kitob'); await p.keyboard.press('Enter'); await tap('1-kitob'); await tap('Orqaga'); await has('1 qadamdan 1 tasi'); await shot('goals');
  // Qidiruv: boshqa turdagi tutuq belgisi bilan ham topadi
  await tap('Bosh sahifa'); await shot('home'); await tap('Qidirish'); await p.fill('#q', "tug'ilgan"); await has('Onamning'); await p.fill('#q', 'oila'); await has('<b>Oila</b>'); await shot('search');
  // Zaxira va PIN
  await tap('Bosh sahifa'); await tap('Sozlamalar'); await shot('settings'); await p.check('#diaryOn'); assert.equal(await p.evaluate(() => window.alarms.length), 3);
  await tap('Nusxani saqlash'); const exp = await p.evaluate(() => window.exp);
  await tap('PIN-kod o‘rnatish'); await f('a', '1234'); await f('b', '1234'); await ok(); await p.evaluate(() => restored('{"x":1}')); await has('zaxira fayli emas');
  await p.evaluate(() => { db = Logic.empty(); commit(); }); await p.evaluate(t => restored(t), exp); await has('1 kunlik yozuv, 2 ta mashq'); await ok();
  await p.evaluate(() => { db.settings.pin = '1234'; commit(); });
  await p.reload(); await shot('lock'); for (const n of '1111') await p.click(`[data-pin="${n}"]`); await has('PIN noto‘g‘ri'); for (const n of '1234') await p.click(`[data-pin="${n}"]`); assert(await p.locator('#lock').isHidden()); await p.click('.folder.say'); await has('Samarqand');
  assert.equal(await p.evaluate(() => { appBack(); return appBack(); }), false);
  // Tor ekran va tungi rejim
  await p.setViewportSize({ width: 320, height: 640 }); await shot('home-320'); for (const v of ['ex', 'rem', 'settings']) { await p.evaluate(v => go({ v }), v); await shot(v + '-320'); }
  await p.evaluate(() => go({ v: 'exday', k: '2027-01-06' })); await p.setViewportSize({ width: 390, height: 844 }); await p.emulateMedia({ colorScheme: 'dark' }); await shot('dark-ex'); await tap('Bosh sahifa'); await shot('dark-home');
  await p.evaluate(() => go({ v: 'dday', k: '2027-01-01' })); await shot('dark-diary');
  // Buzilgan fayl ustidan yozilmaydi
  await p.evaluate(() => localStorage.setItem('f', '{buzuq')); await p.reload(); await has('Yozuvlar ochilmadi'); await tap('Yopish'); await p.evaluate(() => { db.diary['2027-01-02'] = { text: 'x', mood: 0 }; commit(); }); assert.equal(await p.evaluate(() => localStorage.getItem('f')), '{buzuq');
  assert.deepEqual(errs, []); console.log('Hammasi o‘tdi'); await b.close();
})().catch(e => { // eslint-disable-line
  console.error(e); process.exit(1); });
