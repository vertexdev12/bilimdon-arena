/**
 * Viktorina savollar banki: qo'lda yozilgan bo'limlar + davlatlar ro'yxatidan yasalgan geografiya savollari.
 * Yangi bo'lim qo'shish: shu papkaga fayl yozing va CATEGORY_FILES ga bir qator qo'shing.
 */
import { COUNTRIES, CONTINENT_NAMES, type Continent } from '../countries';
import uzbekistan from './uzbekistan';
import history from './history';
import geography from './geography';
import science from './science';
import biology from './biology';
import math from './math';
import literature from './literature';
import technology from './technology';
import sport from './sport';
import general from './general';

export type Difficulty = 1 | 2 | 3;
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { 1: 'Oson', 2: "O'rtacha", 3: 'Qiyin' };

export interface QuizQuestion {
  id: string;
  category: QuizCategory;
  difficulty: Difficulty;
  text: string;
  answer: string;
  /** chalg'ituvchi variantlar (kamida 3 ta) */
  wrong: string[];
}

export const QUIZ_CATEGORIES = {
  uzbekiston: "O'zbekiston",
  tarix: 'Jahon tarixi',
  geografiya: 'Geografiya',
  fan: 'Fizika, kimyo, astronomiya',
  biologiya: 'Biologiya',
  matematika: 'Matematika',
  adabiyot: 'Adabiyot va til',
  texnologiya: 'Texnologiya',
  sport: 'Sport',
  umumiy: 'Umumiy bilim',
} as const;
export type QuizCategory = keyof typeof QUIZ_CATEGORIES;

const CATEGORY_FILES: [QuizCategory, string][] = [
  ['uzbekiston', uzbekistan], ['tarix', history], ['geografiya', geography], ['fan', science], ['biologiya', biology],
  ['matematika', math], ['adabiyot', literature], ['texnologiya', technology], ['sport', sport], ['umumiy', general],
];

/** Qisqa barqaror id (takrorlanmaslik tarixini saqlash uchun) */
function hashId(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function parseBank(category: QuizCategory, text: string): QuizQuestion[] {
  return text.trim().split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((line) => {
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length !== 6) throw new Error(`Savol formati noto'g'ri (${category}): ${line}`);
    const [d, q, answer, ...wrong] = parts as [string, string, string, string, string, string];
    return { id: hashId(q), category, difficulty: Number(d) as Difficulty, text: q, answer, wrong };
  });
}

const sample = <T>(arr: T[], n: number, rnd = Math.random) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, n);
};

/** Davlatlar ro'yxatidan: poytaxt, teskari poytaxt va qit'a savollari (deterministik). */
function countryQuestions(): QuizQuestion[] {
  // Deterministik tasodif — savollar har ishga tushganda bir xil bo'lsin (id barqaror qoladi)
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const withCapital = COUNTRIES.filter((c) => c.capital);
  const out: QuizQuestion[] = [];
  const push = (difficulty: Difficulty, text: string, answer: string, pool: string[]) => {
    const wrong = sample(pool.filter((x) => x !== answer), 3, rnd);
    out.push({ id: hashId(text), category: 'geografiya', difficulty, text, answer, wrong });
  };
  for (const c of withCapital) {
    const near = withCapital.filter((x) => x.continent === c.continent).map((x) => x.capital!);
    push(c.tier, `${c.name}ning poytaxti qaysi shahar?`, c.capital!, near.length >= 4 ? near : withCapital.map((x) => x.capital!));
    if (c.tier <= 2) {
      const names = withCapital.filter((x) => x.continent === c.continent).map((x) => x.name);
      push(c.tier, `${c.capital} qaysi davlatning poytaxti?`, c.name, names);
    }
  }
  const continents = Object.keys(CONTINENT_NAMES) as Continent[];
  for (const c of COUNTRIES) {
    if (c.tier === 1 || c.noContinentQuestion) continue;
    push(c.tier === 2 ? 1 : 2, `${c.name} qaysi qit'ada joylashgan?`, CONTINENT_NAMES[c.continent], continents.map((k) => CONTINENT_NAMES[k]));
  }
  return out;
}

function build(): QuizQuestion[] {
  const all = [...CATEGORY_FILES.flatMap(([cat, text]) => parseBank(cat, text)), ...countryQuestions()];
  const seen = new Set<string>();
  return all.filter((q) => (seen.has(q.text) ? false : (seen.add(q.text), true)));
}

export const QUIZ_BANK: QuizQuestion[] = build();

export interface QuizPickOptions {
  difficulty?: Difficulty;
  category?: QuizCategory;
  /** shu chatda yaqinda tushgan savollar id'lari — takrorlanmasin */
  exclude?: ReadonlySet<string>;
}

/**
 * n ta tasodifiy savol. Qiyinlik berilmasa: ~30% oson, 40% o'rtacha, 30% qiyin, osondan qiyinga tartibda.
 * Geografiya savollari juda ko'p — aralash rejimda ular ko'pi bilan 30% bo'ladi.
 */
export function pickQuizQuestions(n = 10, opts: QuizPickOptions = {}, rnd = Math.random): QuizQuestion[] {
  const fresh = (list: QuizQuestion[]) => {
    const f = list.filter((q) => !opts.exclude?.has(q.id));
    return f.length >= n ? f : list; // hammasi tushib bo'lgan bo'lsa — qaytadan
  };
  let pool = fresh(QUIZ_BANK.filter((q) => (!opts.category || q.category === opts.category) && (!opts.difficulty || q.difficulty === opts.difficulty)));
  if (opts.difficulty || opts.category) return sample(pool, n, rnd).sort((a, b) => a.difficulty - b.difficulty);

  const out: QuizQuestion[] = [];
  const maxGeo = Math.ceil(n * 0.3);
  const quota: [Difficulty, number][] = [[1, Math.round(n * 0.3)], [3, Math.round(n * 0.3)]];
  quota.splice(1, 0, [2, n - quota[0]![1] - quota[1]![1]]);
  for (const [d, k] of quota) {
    for (const q of sample(pool.filter((x) => x.difficulty === d), pool.length, rnd)) {
      if (out.filter((x) => x.difficulty === d).length >= k) break;
      if (q.category === 'geografiya' && out.filter((x) => x.category === 'geografiya').length >= maxGeo) continue;
      out.push(q);
    }
  }
  pool = pool.filter((q) => !out.includes(q));
  out.push(...sample(pool, n - out.length, rnd));
  return out.sort((a, b) => a.difficulty - b.difficulty);
}

/** Foydalanuvchi yozgan so'zdan qiyinlik yoki bo'limni aniqlaydi: "/quiz qiyin", "/quiz tarix" */
export function parseQuizArg(arg: string): Pick<QuizPickOptions, 'difficulty' | 'category'> {
  const a = arg.trim().toLowerCase().replace(/[`'‘’ʻʼ]/g, "'");
  if (!a) return {};
  if (a.startsWith('oson')) return { difficulty: 1 };
  if (a.startsWith("o'rta") || a.startsWith('orta')) return { difficulty: 2 };
  if (a.startsWith('qiyin')) return { difficulty: 3 };
  const cat = (Object.keys(QUIZ_CATEGORIES) as QuizCategory[]).find((k) => k.startsWith(a.replace(/'/g, '')) || a.startsWith(k));
  return cat ? { category: cat } : {};
}
