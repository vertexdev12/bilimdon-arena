/** Bayroq o'yini: 195 davlat, o'xshash bayroqlar chalg'ituvchi variant sifatida */
import { COUNTRIES, SIMILAR_FLAGS, countryByCode, type Country } from './countries';
import { shuffle, toChoice, type Rnd } from './random';

export interface FlagQuestion {
  country: Country;
  /** Telegram rasmni shu manzildan o'zi yuklab oladi */
  imageUrl: string;
  options: string[];
  correct: number;
}

export const flagImageUrl = (code: string) => `https://flagcdn.com/w640/${code.toLowerCase()}.png`;

/** O'xshash bayroqlar → o'sha qit'a → istalgan davlat tartibida 3 ta chalg'ituvchi */
export function flagDistractors(c: Country, rnd: Rnd = Math.random): Country[] {
  const out: Country[] = [];
  const add = (list: Country[]) => {
    for (const x of shuffle(list, rnd)) if (out.length < 3 && x.code !== c.code && !out.includes(x)) out.push(x);
  };
  const similar = SIMILAR_FLAGS.filter((g) => g.includes(c.code)).flat().map((code) => countryByCode.get(code)!);
  add(similar);
  add(COUNTRIES.filter((x) => x.continent === c.continent));
  add(COUNTRIES);
  return out;
}

export function flagQuestion(c: Country, rnd: Rnd = Math.random): FlagQuestion {
  const { options, correct } = toChoice(c.name, flagDistractors(c, rnd).map((x) => x.name), rnd);
  return { country: c, imageUrl: flagImageUrl(c.code), options, correct };
}

/** n ta savol: osondan qiyinga (taxminan 30% oson, 40% o'rtacha, 30% qiyin), takrorsiz */
export function flagQuestions(n = 10, rnd: Rnd = Math.random, exclude: ReadonlySet<string> = new Set()): FlagQuestion[] {
  const byTier = (t: number) => shuffle(COUNTRIES.filter((c) => c.tier === t && !exclude.has(c.code)), rnd);
  const easy = Math.round(n * 0.3), hard = Math.round(n * 0.3);
  const chosen = [...byTier(1).slice(0, easy), ...byTier(2).slice(0, n - easy - hard), ...byTier(3).slice(0, hard)];
  // exclude juda katta bo'lsa — yetishmaganini qolganlardan to'ldiramiz
  for (const c of shuffle(COUNTRIES, rnd)) if (chosen.length < n && !chosen.includes(c)) chosen.push(c);
  return chosen.map((c) => flagQuestion(c, rnd));
}
