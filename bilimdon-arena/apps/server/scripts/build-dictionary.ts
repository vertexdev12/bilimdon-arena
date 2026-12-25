/**
 * So'z zanjiri lug'atini yig'ish (bir martalik, natija data/ ga yoziladi va repoga qo'shiladi).
 *
 *   npx tsx apps/server/scripts/build-dictionary.ts <manbalar papkasi>
 *
 * Manbalar (papka ichida git clone qilingan):
 *   u2b3k_uz-hunspell/uz_UZ.dic         — Hunspell imlo lug'ati, ~95 ming so'z (GPL-3.0)
 *   kodchi_uzbek-words/*.txt            — kirill yozuvidagi ~32 ming so'z (GPL-2.0)
 *   Lochinbekov_uzbek-names/ismlar.json — ~13,8 ming o'zbekcha ism (MIT)
 *
 * Chiqish:
 *   data/uz-words-extra.txt — asosiy lug'atda (uz-dictionary.txt) yo'q umumiy so'zlar
 *   data/uz-names.txt       — ismlar va joy nomlari (davlatlar, poytaxtlar, O'zbekiston viloyat/shaharlari)
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cyrToLat, normalizeUz } from '@bilimdon/shared';
import { COUNTRIES } from '../src/content/countries';

const src = process.argv[2];
if (!src) throw new Error('Manbalar papkasini bering');
const data = join(import.meta.dirname, '../data');
const clean = (w: string) => normalizeUz(w).replace(/^[^a-z']+|[^a-z']+$/g, '');
const ok = (w: string) => /^[a-z']+(-[a-z']+)?$/.test(w) && w.length >= 2 && w.length <= 30 && !/''|^'|-'/.test(w);

const base = new Set(readFileSync(join(data, 'uz-dictionary.txt'), 'utf8').split('\n').map(clean).filter(Boolean));

// 1) Hunspell: faqat kichik harfli (atoqli otlar — dori, klub, otasining ismi kabi keraksizlari bor — olinmaydi)
const hun = readFileSync(join(src, 'u2b3k_uz-hunspell/uz_UZ.dic'), 'utf8').split('\n').slice(1)
  .map((l) => l.split('/')[0]!.trim()).filter((w) => w && w[0] === w[0]!.toLowerCase()).map(clean);

// 2) Kirill ro'yxat: "so'z<TAB>turkum"
const kodchiDir = join(src, 'kodchi_uzbek-words');
const kodchi = readdirSync(kodchiDir).filter((f) => f.endsWith('.txt'))
  .flatMap((f) => readFileSync(join(kodchiDir, f), 'utf8').split('\n'))
  .map((l) => l.split('\t')[0]!.trim()).filter(Boolean).map((w) => clean(cyrToLat(w)));

const extra = [...new Set([...hun, ...kodchi])].filter((w) => ok(w) && !base.has(w)).sort();

// 3) Ismlar + joy nomlari
const ismlar = Object.values(JSON.parse(readFileSync(join(src, 'Lochinbekov_uzbek-names/ismlar.json'), 'utf8')) as Record<string, string[]>).flat();
const UZ_PLACES = `Toshkent Samarqand Buxoro Xiva Urganch Nukus Navoiy Qarshi Termiz Jizzax Guliston Andijon Namangan Farg'ona Qo'qon Marg'ilon
  Chirchiq Olmaliq Angren Bekobod Ohangaron Yangiyo'l Zarafshon Kattaqo'rg'on Shahrisabz Kitob Denov Sherobod Asaka Xonobod Chust Kosonsoy
  Pop Uchqo'rg'on Quva Rishton Beshariq Oltiariq Shovot Xonqa Beruniy To'rtko'l Xo'jayli Mo'ynoq Qo'ng'irot Chimboy Kogon G'ijduvon Romitan
  Vobkent Shofirkon Qorako'l Olot Nurota Uchquduq Konimex G'uzor Koson Muborak Yakkabog' Kitob Boysun Sariosiyo Urgut Jomboy Ishtixon
  Paxtakor G'allaorol Zomin Do'stlik Sirdaryo Yangiyer Shirin Baxt Qoraqalpog'iston Xorazm Qashqadaryo Surxondaryo Zarafshon Orol Amudaryo
  Sirdaryo Chorvoq Chimyon Bo'stonliq Parkent Piskent Bo'ka Oqqo'rg'on Zangiota Qibray Yuqorichirchiq Quyichirchiq O'rtachirchiq`.split(/\s+/);
const places = [...UZ_PLACES, ...COUNTRIES.flatMap((c) => [c.name, c.capital ?? ''])].flatMap((p) => p.split(/\s+/));
const names = [...new Set([...ismlar, ...places].map(clean))].filter((w) => ok(w) && !base.has(w)).sort();

writeFileSync(join(data, 'uz-words-extra.txt'), extra.join('\n') + '\n');
writeFileSync(join(data, 'uz-names.txt'), names.join('\n') + '\n');
console.log(`asosiy: ${base.size}, qo'shimcha so'zlar: ${extra.length}, ism/joy: ${names.length}, jami: ${base.size + extra.length + names.length}`);
