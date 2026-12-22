import { sql } from 'drizzle-orm';
import { GAMES } from '@bilimdon/shared';
import { db, schema } from './client';

/** Boshlang'ich ma'lumotlar: o'yin turlari va do'kon. Idempotent. Viktorina savollari kodda (content/quiz). */
export async function seedIfEmpty() {
  await db.insert(schema.gameTypes)
    .values(GAMES.map((g) => ({ slug: g.slug, title: g.title, category: g.category, surface: g.surface, status: g.status })))
    // nom/holat koddan yangilanadi; admin o'chirgan (isEnabled=false) o'yin o'chiqligicha qoladi
    .onConflictDoUpdate({ target: schema.gameTypes.slug, set: { title: sql`excluded.title`, category: sql`excluded.category`, surface: sql`excluded.surface`, status: sql`excluded.status` } });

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
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedIfEmpty().then(() => { console.log('✅ Seed bajarildi'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
}
