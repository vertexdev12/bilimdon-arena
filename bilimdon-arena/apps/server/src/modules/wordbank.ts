/**
 * So'zlar ombori: So'z top uchun tushuntiriladigan so'zlar va So'z zanjiri uchun lug'at.
 * Ichki ro'yxatlar + admin paneldan qo'shilgan so'zlar (game_words jadvali).
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, desc, eq, sql } from 'drizzle-orm';
import { cyrToLat, hasCyrillic, normalizeUz, splitUzLetters } from '@bilimdon/shared';
import { db, schema } from '../db/client';
import { KROKODIL_WORDS } from '../content/krokodil';

export const WORD_GAMES = ['soztop', 'zanjir'] as const;
export type WordGame = (typeof WORD_GAMES)[number];

/** So'zni taqqoslash shakli: kichik harf, yagona apostrof, chetidagi tinish belgilarisiz */
export const cleanWord = (w: string) => normalizeUz(hasCyrillic(w) ? cyrToLat(w) : w).replace(/^[^a-z']+|[^a-z']+$/g, '');

// ───────── Lug'at: asosiy (~30 ming) + qo'shimcha (~64 ming) + ismlar va joy nomlari (~12 ming) ─────────
// Fayllar scripts/build-dictionary.ts bilan yig'ilgan (manbalar va litsenziyalar: data/*.LICENSE.md)
const DICT_FILES = ['uz-dictionary.txt', 'uz-words-extra.txt', 'uz-names.txt'] as const;
let dict: Set<string> | null = null;
let names: Set<string> | null = null;
function dataDir() {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [join(process.cwd(), 'data'), join(process.cwd(), 'apps/server/data'), join(here, '../data'), join(here, '../../data')];
  return candidates.find((d) => existsSync(join(d, DICT_FILES[0]))) ?? null;
}
const readWords = (dir: string, f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8').split('\n').map(cleanWord).filter(Boolean) : []);
export function dictionary(): Set<string> {
  if (dict) return dict;
  const dir = dataDir();
  if (!dir) {
    console.warn("[wordbank] lug'at fayllari topilmadi — So'z zanjiri faqat admin qo'shgan so'zlarni biladi");
    return (dict = new Set());
  }
  const nm = readWords(dir, 'uz-names.txt');
  names = new Set(nm);
  dict = new Set([...readWords(dir, 'uz-dictionary.txt'), ...readWords(dir, 'uz-words-extra.txt'), ...nm]);
  return dict;
}
/** ism yoki joy nomimi (javob xabarida belgilash uchun) */
export const isProperName = (w: string) => { dictionary(); return !!names?.has(cleanWord(w)); };

// ───────── Admin qo'shgan so'zlar (30 s kesh) ─────────
const cache = new Map<WordGame, { at: number; words: string[]; set: Set<string> }>();
async function customWordsEntry(game: WordGame) {
  const c = cache.get(game);
  if (c && Date.now() - c.at < 30_000) return c;
  const rows = await db.select({ word: schema.gameWords.word }).from(schema.gameWords).where(eq(schema.gameWords.game, game));
  const words = rows.map((r) => r.word);
  const e = { at: Date.now(), words, set: new Set(words) };
  cache.set(game, e);
  return e;
}
async function customWords(game: WordGame) {
  return (await customWordsEntry(game)).words;
}
export const builtInCount = (game: WordGame) => (game === 'soztop' ? KROKODIL_WORDS.length : dictionary().size);

export function listCustomWords(game: WordGame, limit = 500) {
  return db.select({ id: schema.gameWords.id, word: schema.gameWords.word, createdAt: schema.gameWords.createdAt })
    .from(schema.gameWords).where(eq(schema.gameWords.game, game)).orderBy(desc(schema.gameWords.id)).limit(limit);
}

/** Bir nechta so'z qo'shish (takrorlar va ichki ro'yxatda borlari o'tkazib yuboriladi) */
export async function addCustomWords(game: WordGame, words: string[], addedBy: number) {
  const builtin = game === 'soztop' ? new Set(KROKODIL_WORDS.map((w) => cleanPhrase(w.word))) : dictionary();
  const clean = [...new Set(words.map((w) => (game === 'soztop' ? cleanPhrase(w) : cleanWord(w))).filter((w) => w.length >= 2 && w.length <= 40))];
  const fresh = clean.filter((w) => !builtin.has(w) && (game === 'soztop' || /^[a-z']+(-[a-z']+)?$/.test(w)));
  let added = 0;
  for (const word of fresh) {
    const r = await db.insert(schema.gameWords).values({ game, word, addedBy }).onConflictDoNothing().returning({ id: schema.gameWords.id });
    added += r.length;
  }
  cache.delete(game);
  return { added, skipped: words.length - added };
}

export async function deleteCustomWord(id: number) {
  const [r] = await db.delete(schema.gameWords).where(eq(schema.gameWords.id, id)).returning({ game: schema.gameWords.game });
  if (r) cache.delete(r.game as WordGame);
}

// ───────── So'z top ─────────
/** ibora (bir necha so'z) uchun: har bir so'z cleanWord, orasida bitta probel */
export const cleanPhrase = (w: string) => normalizeUz(w).split(' ').map(cleanWord).filter(Boolean).join(' ');

export async function soztopPool(): Promise<{ word: string; topic: string }[]> {
  const extra = await customWords('soztop');
  return [...KROKODIL_WORDS, ...extra.map((word) => ({ word, topic: "Admin qo'shgan" }))];
}

// ───────── So'z zanjiri ─────────
export async function isKnownWord(word: string) {
  const w = cleanWord(word);
  return dictionary().has(w) || (await customWordsEntry('zanjir')).set.has(w);
}

// ───────── Lug'atda topilmagan so'zlar (admin ko'rib chiqadi) ─────────
/** O'yinchi aytgan, lug'atda yo'q so'z: sanog'i oshadi (eng ko'p aytilganlari ro'yxat boshida) */
export async function recordMiss(word: string, chatId: number) {
  const w = cleanWord(word);
  if (!/^[a-z']+(-[a-z']+)?$/.test(w) || w.length < 2 || w.length > 30) return;
  await db.insert(schema.wordMisses).values({ game: 'zanjir', word: w, lastChatId: chatId })
    .onConflictDoUpdate({ target: [schema.wordMisses.game, schema.wordMisses.word], set: { count: sql`${schema.wordMisses.count} + 1`, lastChatId: chatId, lastAt: new Date() } });
}

export function listMisses(limit = 200) {
  return db.select({ word: schema.wordMisses.word, count: schema.wordMisses.count, lastAt: schema.wordMisses.lastAt })
    .from(schema.wordMisses).where(eq(schema.wordMisses.game, 'zanjir'))
    .orderBy(desc(schema.wordMisses.count), desc(schema.wordMisses.lastAt)).limit(limit);
}

/** Admin: topilmagan so'zlarni lug'atga qo'shadi (approve) yoki ro'yxatdan olib tashlaydi */
export async function resolveMisses(words: string[], approve: boolean, adminId: number) {
  const clean = words.map(cleanWord).filter(Boolean);
  const r = approve ? await addCustomWords('zanjir', clean, adminId) : { added: 0, skipped: 0 };
  for (const w of clean) await db.delete(schema.wordMisses).where(and(eq(schema.wordMisses.game, 'zanjir'), eq(schema.wordMisses.word, w)));
  return { ...r, removed: clean.length };
}

/** So'zning birinchi harfi (o', g', sh, ch — bitta harf) */
export const firstLetter = (word: string) => splitUzLetters(cleanWord(word))[0] ?? '';

let starts: Set<string> | null = null;
/** lug'atda shu harf bilan boshlanadigan so'z bormi (ng, ' kabi harflar bilan so'z boshlanmaydi) */
const canStart = (l: string) => (starts ??= new Set([...dictionary()].map((w) => splitUzLetters(w)[0]!))).has(l);

/** Zanjirdagi keyingi harf: oxirgi harf; u bilan so'z boshlanmasa — undan oldingisi */
export function chainLetter(word: string) {
  const ls = splitUzLetters(cleanWord(word)).filter((l) => l !== "'" && l !== '-');
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i] === 'ng' ? 'g' : ls[i]!;
    if (canStart(l)) return l;
  }
  return ls[ls.length - 1] ?? 'a';
}

/** Boshlang'ich so'z: hammaga tanish, bitta so'zli, lug'atdagi so'z */
export function starterWord(rnd = Math.random) {
  const pool = KROKODIL_WORDS.map((w) => w.word).filter((w) => /^[a-z']+$/.test(w) && dictionary().has(w));
  return pool[Math.floor(rnd() * pool.length)] ?? 'olma';
}

