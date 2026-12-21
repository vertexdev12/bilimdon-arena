import { count } from 'drizzle-orm';
import { GAMES } from '@bilimdon/shared';
import { db, schema } from './client';
import { TARIX, GEOGRAFIYA } from '../data/questions';

/** Boshlang'ich ma'lumotlar: o'yin turlari, do'kon, tizim quizlari. Idempotent. */
export async function seedIfEmpty() {
  await db.insert(schema.gameTypes)
    .values(GAMES.map((g) => ({ slug: g.slug, title: g.title, category: g.category, surface: g.surface, status: g.status })))
    .onConflictDoNothing();

  const items: (typeof schema.shopItems.$inferInsert)[] = [
    // Profil ramkalari
    { id: 'frame_silver', category: 'frame', title: 'Kumush ramka', priceCoins: 300, sort: 1 },
    { id: 'frame_gold', category: 'frame', title: 'Oltin ramka', priceCoins: 800, sort: 2 },
    { id: 'frame_neon', category: 'frame', title: 'Neon ramka', priceCoins: 1200, sort: 3 },
    { id: 'frame_fire', category: 'frame', title: 'Olov ramka', priceCoins: 2000, sort: 4 },
    // Nishonlar
    { id: 'badge_brain', category: 'badge', title: 'Animatsiyali "Bilimdon" nishoni', priceCoins: 600, sort: 10 },
    // O'yin skinlari
    { id: 'skin_chess_marble', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Marmar taxta', priceCoins: 700, sort: 20 },
    { id: 'skin_chess_neon', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Neon figuralar', priceCoins: 900, sort: 21 },
    { id: 'skin_ludo_gold', category: 'skin', gameSlug: 'ludo', title: 'Ludo: Oltin toshlar', priceCoins: 700, sort: 22, isActive: false },
    { id: 'skin_shayba_ice', category: 'skin', gameSlug: 'shayba', title: 'Shayba: Muz maydon', priceCoins: 700, sort: 23, isActive: false },
    { id: 'skin_tennis_pro', category: 'skin', gameSlug: 'tennis', title: 'Stol tennisi: Pro raketka', priceCoins: 700, sort: 24, isActive: false },
    // Quiz boostlari (rasmiy turnirlarda cheklangan)
    { id: 'boost_5050', category: 'boost', gameSlug: 'quiz', title: '50/50', priceCoins: 50, allowedInTournaments: false, sort: 30 },
    { id: 'boost_freeze', category: 'boost', gameSlug: 'quiz', title: 'Vaqtni to\'xtatish (5s)', priceCoins: 70, allowedInTournaments: false, sort: 31 },
    // Stars orqali tanga paketlari
    { id: 'coins_500', category: 'coins', title: '500 tanga', priceStars: 50, payload: { coins: 500 }, sort: 40 },
    { id: 'coins_1200', category: 'coins', title: '1200 tanga (+20%)', priceStars: 100, payload: { coins: 1200 }, sort: 41 },
    { id: 'coins_3000', category: 'coins', title: '3000 tanga (+50%)', priceStars: 200, payload: { coins: 3000 }, sort: 42 },
    // Referal mukofotlari (sotilmaydi)
    { id: 'chest_friends', category: 'badge', title: 'Do\'stlar sandig\'i', isActive: false, sort: 90 },
    { id: 'emoji_pack_friends', category: 'badge', title: 'Do\'stlar emoji to\'plami', isActive: false, sort: 91 },
  ];
  await db.insert(schema.shopItems).values(items).onConflictDoNothing();

  const [{ n }] = await db.select({ n: count() }).from(schema.quizzes);
  if (Number(n) === 0) {
    for (const [slug, title, subject, list] of [['tarix', 'O\'zbekiston tarixi', 'tarix', TARIX], ['geografiya', 'Geografiya', 'geografiya', GEOGRAFIYA]] as const) {
      const [q] = await db.insert(schema.quizzes).values({ slug, title, subject }).returning();
      await db.insert(schema.questions).values(list.map((x) => ({ quizId: q!.id, text: x.text, options: x.options, correctIndex: x.correct, explanation: x.explanation })));
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedIfEmpty().then(() => { console.log('✅ Seed bajarildi'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
}
