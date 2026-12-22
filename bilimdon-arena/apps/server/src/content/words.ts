/** So'z o'yini: aralashtirilgan harflardan so'z tuzish. Qator: "Mavzu: so'z so'z ..." */
import { splitUzLetters } from '@bilimdon/shared';
import { shuffle, type Rnd } from './random';

const DATA = `
Meva: olma nok uzum anor anjir behi o'rik shaftoli olcha gilos qovun tarvuz xurmo limon banan apelsin mandarin yong'oq bodom pista qulupnay malina jiyda
Sabzavot: sabzi piyoz karam bodring pomidor kartoshka sholg'om lavlagi turp qalampir baqlajon qovoq sarimsoq ismaloq rediska
Hayvon: ot sigir qo'y echki tuya eshak it mushuk sher yo'lbars bo'ri tulki ayiq quyon kiyik fil jirafa maymun zebra sincap kirpi toshbaqa timsoh ilon kenguru
Qush: burgut lochin qarg'a chumchuq laylak kaptar to'ti bulbul qaldirg'och tovus tustovuq o'rdak g'oz kakku boyqush
Kasb: shifokor o'qituvchi haydovchi oshpaz duradgor dehqon muhandis uchuvchi sartarosh sotuvchi rassom shoir quruvchi hamshira dasturchi jurnalist
Uy-ro'zg'or: stol stul gilam deraza eshik choynak piyola qoshiq pichoq likopcha kursi divan karavot ko'rpa yostiq oyna soat chiroq qozon tandir
Tabiat: quyosh yulduz bulut yomg'ir shamol daryo dengiz ko'l tog' o'rmon cho'l vodiy sharshara kamalak chaqmoq momaqaldiroq qor muz shabnam
Maktab: kitob daftar ruchka qalam sinf parta doska lug'at kutubxona imtihon dars o'quvchi maktab sumka chizg'ich
Transport: mashina avtobus poyezd samolyot velosiped kema tramvay metro vertolyot mototsikl taksi raketa
Sport: futbol shaxmat kurash boks tennis basketbol voleybol suzish yugurish gimnastika chempion stadion medal hakam
Taom: palov somsa manti lag'mon sho'rva shashlik non chuchvara norin halim sumalak qatlama chak-chak murabbo qatiq
Inson: bosh qo'l oyoq ko'z quloq burun yurak tish soch barmoq yelka tizza tirsak qosh kiprik
Tushuncha: do'stlik bilim vatan oila mehnat baxt sabr g'alaba mustaqillik orzu tinchlik mehr hurmat odob sadoqat
Shahar: Toshkent Samarqand Buxoro Xiva Namangan Andijon Farg'ona Qarshi Termiz Nukus Urganch Jizzax Guliston Navoiy Qo'qon Marg'ilon Shahrisabz
Texnologiya: kompyuter telefon internet klaviatura monitor printer dastur sichqoncha kamera robot planshet
Kiyim: do'ppi chopon ko'ylak shim kurtka palto etik tufli shapka qalpoq ro'mol paypoq qo'lqop belbog' kamar
`;

export interface WordEntry { word: string; topic: string }

export const WORDS: WordEntry[] = DATA.trim().split('\n').flatMap((line) => {
  const [topic, list] = line.split(':') as [string, string];
  return list.trim().split(/\s+/).map((w) => ({ word: w.toLowerCase(), topic: topic.trim() }));
});

export interface WordPuzzle { word: string; topic: string; letters: string[]; scrambled: string[] }

export function scramble(word: string, rnd: Rnd = Math.random): string[] {
  const letters = splitUzLetters(word.replace(/-/g, ''));
  let mixed = shuffle(letters, rnd);
  for (let i = 0; i < 8 && mixed.join('') === letters.join(''); i++) mixed = shuffle(letters, rnd);
  return mixed;
}

/** n ta so'z: qisqadan uzunga (osondan qiyinga), takrorsiz */
export function wordPuzzles(n = 10, rnd: Rnd = Math.random): WordPuzzle[] {
  const pool = shuffle(WORDS.filter((w) => splitUzLetters(w.word).length >= 4), rnd).slice(0, n);
  return pool
    .map((w) => ({ ...w, letters: splitUzLetters(w.word.replace(/-/g, '')), scrambled: scramble(w.word, rnd) }))
    .sort((a, b) => a.letters.length - b.letters.length);
}
