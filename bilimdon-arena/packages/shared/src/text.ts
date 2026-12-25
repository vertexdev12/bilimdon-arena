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

// ───────── Kirill → lotin (o'zbek imlosi qoidalari bilan) ─────────
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ғ: "g'", д: 'd', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', қ: 'q', л: 'l', м: 'm',
  н: 'n', о: 'o', ў: "o'", п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ҳ: 'h', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: "'", ь: '', ы: 'i', э: 'e', ё: 'yo', ю: 'yu', я: 'ya',
};
const CYR_VOWEL = /[аеёиоуўэюяaeiou]/i;

/**
 * O'zbek kirill matnini lotinga o'giradi (o'yinchi kirillcha yozsa ham so'z qabul qilinsin).
 * е — so'z boshida va unlidan keyin "ye", aks holda "e"; ц — so'z boshida "s", unlidan keyin "ts".
 */
export function cyrToLat(input: string): string {
  const s = input.toLowerCase();
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    const prev = i > 0 ? s[i - 1]! : '';
    const atStart = !prev || !/[\p{L}']/u.test(prev);
    if (c === 'е') out += atStart || CYR_VOWEL.test(prev) || prev === 'ъ' || prev === 'ь' ? 'ye' : 'e';
    else if (c === 'ц') out += atStart || !CYR_VOWEL.test(prev) ? 's' : 'ts';
    else out += CYR[c] ?? c;
  }
  return out;
}

export const hasCyrillic = (s: string) => /[\u0400-\u04FF]/.test(s);
