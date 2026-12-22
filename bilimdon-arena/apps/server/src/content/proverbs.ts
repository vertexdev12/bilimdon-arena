/** Maqollar o'yini. Qator: "boshi | davomi" */
import { shuffle, toChoice, type Rnd } from './random';

const DATA = `
Bir yigitga | yetmish hunar oz
Ko'z qo'rqoq, | qo'l botir
Birlashgan o'zar, | birlashmagan to'zar
Ilm olish — | igna bilan quduq qazish
Yaxshi gap bilan | ilon inidan chiqar
Sabr tagi — | sariq oltin
Mehnatning tagi — | rohat
Do'st achitib gapirar, | dushman kuldirib
Oz-oz o'rganib | dono bo'lur
Til — | dil kaliti
Bugungi ishni | ertaga qoldirma
Yetti o'lchab, | bir kes
Daraxt ildizi bilan, | odam do'sti bilan
O'qigan o'zar, | o'qimagan to'zar
Hunarli kishi | xor bo'lmas
Ona yurting — | oltin beshiging
Qars | ikki qo'ldan chiqadi
Tomchi-tomchi | ko'l bo'lur
Har kimning o'z | ko'nglida bor
Shoshgan qiz | erga yolchimas
Ish ishtaha | ochar
Kuch — | birlikda
Kattaga hurmatda, | kichikka izzatda bo'l
Bilagi zo'r birni yiqar, | bilimi zo'r mingni
Mehnat qilsang | rohat ko'rasan
Yaxshidan | bog' qoladi
Yomondan | dog' qoladi
Do'st boshga | qarar, dushman oyoqqa
Sog'liq — | tuman boylik
Vaqting ketdi — | baxting ketdi
Avval o'yla, | keyin so'yla
Ota-onang | qadriga yet
Tilga e'tibor — | elga e'tibor
Uyat o'limdan | qattiq
Nima eksang, | shuni o'rasan
Mehmon | otangdan ulug'
Odobli bola — | elga manzur
Ko'p o'qigan | ko'p biladi
Ish qilsang | xor bo'lmaysan
Gap — | gapdan chiqadi
Tirishqoq bola — | elning chirog'i
Kuchsizni yiqitish — | mardlik emas
Oltin | o'tda bilinar, odam — mehnatda
Xalq aytsa, | xato aytmaydi
Mard | maydonda sinalar
Qo'shning tinch — | sen tinch
Sabrli | murodiga yetar
Har ishning | o'z vaqti bor
Kitob — | bilim bulog'i
Ishonch | qozonish qiyin, yo'qotish oson
`;

export interface Proverb { start: string; end: string }
export const PROVERBS: Proverb[] = DATA.trim().split('\n').map((l) => {
  const [start, end] = l.split('|').map((s) => s.trim()) as [string, string];
  return { start, end };
});

export interface ProverbQuestion { proverb: Proverb; options: string[]; correct: number }

export function proverbQuestions(n = 10, rnd: Rnd = Math.random): ProverbQuestion[] {
  return shuffle(PROVERBS, rnd).slice(0, n).map((p) => {
    const wrong = shuffle(PROVERBS.filter((x) => x.end !== p.end), rnd).slice(0, 3).map((x) => x.end);
    return { proverb: p, ...toChoice(p.end, wrong, rnd) };
  });
}
