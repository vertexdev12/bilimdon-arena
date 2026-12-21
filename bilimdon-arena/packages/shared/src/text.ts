/**
 * O'zbek lotin yozuvidagi apostrof variantlarini (ʻ ʼ ’ ‘ ` ´) yagona ASCII ' ga keltiradi
 * va matnni taqqoslash uchun normallashtiradi.
 */
export function normalizeUz(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u02BB\u02BC\u2018\u2019\u0060\u00B4]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** O'zbek alifbosidagi qo'sh belgili harflar bitta harf sifatida sanaladi. */
const DIGRAPHS = ["o'", "g'", 'sh', 'ch', 'ng'];

/** So'zni o'zbek harflariga ajratadi: "o'rmon" -> ["o'", "r", "m", "o", "n"] */
export function splitUzLetters(word: string): string[] {
  const w = normalizeUz(word);
  const out: string[] = [];
  for (let i = 0; i < w.length; ) {
    const two = w.slice(i, i + 2);
    if (DIGRAPHS.includes(two)) {
      out.push(two);
      i += 2;
    } else {
      out.push(w[i]!);
      i += 1;
    }
  }
  return out;
}
