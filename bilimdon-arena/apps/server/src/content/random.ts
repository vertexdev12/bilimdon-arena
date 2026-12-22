/** Kontent generatorlari uchun kichik yordamchilar */
export type Rnd = () => number;

export const shuffle = <T>(arr: readonly T[], rnd: Rnd = Math.random): T[] => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
};
export const pick = <T>(arr: readonly T[], rnd: Rnd = Math.random): T => arr[Math.floor(rnd() * arr.length)]!;
export const randInt = (min: number, max: number, rnd: Rnd = Math.random) => min + Math.floor(rnd() * (max - min + 1));

/** To'g'ri javob + chalg'ituvchilarni aralashtirib, variantli raund ma'lumotini qaytaradi */
export function toChoice(answer: string, wrong: readonly string[], rnd: Rnd = Math.random) {
  const options = shuffle([answer, ...wrong.slice(0, 3)], rnd);
  return { options, correct: options.indexOf(answer) };
}
