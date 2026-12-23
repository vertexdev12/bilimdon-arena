import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { changeCoins } from '../modules/coins';
import { GAMES } from '@bilimdon/shared';
import { db, schema } from './client';

/** Boshlang'ich ma'lumotlar: o'yin turlari va do'kon. Idempotent. Viktorina savollari kodda (content/quiz). */
export async function seedIfEmpty() {
  await db.insert(schema.gameTypes)
    .values(GAMES.map((g) => ({ slug: g.slug, title: g.title, category: g.category, surface: g.surface, status: g.status })))
    // nom/holat koddan yangilanadi; admin o'chirgan (isEnabled=false) o'yin o'chiqligicha qoladi
    .onConflictDoUpdate({ target: schema.gameTypes.slug, set: { title: sql`excluded.title`, category: sql`excluded.category`, surface: sql`excluded.surface`, status: sql`excluded.status` } });

  const items: (typeof schema.shopItems.$inferInsert)[] = [
    // Profil ramkalari (avatar atrofida, reytingda ham ko'rinadi)
    { id: 'frame_silver', category: 'frame', title: 'Kumush ramka', priceCoins: 300, sort: 1 },
    { id: 'frame_gold', category: 'frame', title: 'Oltin ramka', priceCoins: 800, sort: 2 },
    { id: 'frame_neon', category: 'frame', title: 'Neon ramka', description: 'Yonib-o\'chib turadi', priceCoins: 1200, sort: 3 },
    { id: 'frame_aqua', category: 'frame', title: 'Aquamarin ramka', description: 'Yonib-o\'chib turadi', priceCoins: 1500, sort: 4 },
    { id: 'frame_fire', category: 'frame', title: 'Olov ramka', description: 'Aylanuvchi olov', priceCoins: 2000, sort: 5 },
    { id: 'frame_rainbow', category: 'frame', title: 'Kamalak ramka', description: 'Aylanuvchi kamalak', priceCoins: 3000, sort: 6 },
    // Nishonlar: ism yonida (Mini App, guruhdagi /reyting)
    { id: 'badge_star', category: 'badge', title: 'Yulduz nishoni ⭐', priceCoins: 400, sort: 10 },
    { id: 'badge_brain', category: 'badge', title: 'Bilimdon nishoni 🧠', priceCoins: 600, sort: 11 },
    { id: 'badge_fire', category: 'badge', title: 'Olov nishoni 🔥', priceCoins: 900, sort: 12 },
    { id: 'badge_crown', category: 'badge', title: 'Toj nishoni 👑', priceCoins: 1500, sort: 13 },
    { id: 'badge_diamond', category: 'badge', title: 'Olmos nishoni 💎', priceCoins: 2500, sort: 14 },
    // O'yin dizaynlari
    { id: 'skin_chess_marble', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Marmar taxta', priceCoins: 700, sort: 20 },
    { id: 'skin_chess_neon', category: 'skin', gameSlug: 'shaxmat', title: 'Shaxmat: Neon taxta', priceCoins: 900, sort: 21 },
    { id: 'skin_draughts_wood', category: 'skin', gameSlug: 'shashka', title: "Shashka: Yog'och taxta", priceCoins: 600, sort: 22 },
    { id: 'skin_billiard_red', category: 'skin', gameSlug: 'billiard', title: 'Billiard: Qizil movut', priceCoins: 600, sort: 23 },
    { id: 'skin_billiard_blue', category: 'skin', gameSlug: 'billiard', title: "Billiard: Ko'k movut", priceCoins: 600, sort: 24 },
    // Foydali buyumlar (sarflanadi)
    { id: 'boost_streak', category: 'boost', title: 'Seriya himoyasi', description: "Bir kun o'ynamasangiz ham kunlik seriya uzilmaydi (o'zi ishlatiladi)", priceCoins: 150, sort: 30 },
    { id: 'hint_daily', category: 'boost', gameSlug: 'soz', title: "Kunlik so'z: harf ochish", description: "Bugungi so'zdan bitta harfni ochadi (kuniga 2 ta)", priceCoins: 40, sort: 31 },
    // Eski (ishlamagan) boostlar — sotuvdan olinadi, egalariga tanga qaytariladi
    { id: 'boost_5050', category: 'boost', gameSlug: 'quiz', title: '50/50', priceCoins: 50, allowedInTournaments: false, isActive: false, sort: 98 },
    { id: 'boost_freeze', category: 'boost', gameSlug: 'quiz', title: 'Vaqtni to\'xtatish (5s)', priceCoins: 70, allowedInTournaments: false, isActive: false, sort: 99 },
    // Stars orqali tanga paketlari
    { id: 'coins_500', category: 'coins', title: '500 tanga', priceStars: 50, payload: { coins: 500 }, sort: 40 },
    { id: 'coins_1200', category: 'coins', title: '1200 tanga (+20%)', priceStars: 100, payload: { coins: 1200 }, sort: 41 },
    { id: 'coins_3000', category: 'coins', title: '3000 tanga (+50%)', priceStars: 200, payload: { coins: 3000 }, sort: 42 },
    // Referal mukofotlari (sotilmaydi)
    { id: 'chest_friends', category: 'badge', title: 'Do\'stlar sandig\'i', isActive: false, sort: 90 },
    { id: 'emoji_pack_friends', category: 'badge', title: 'Do\'stlar emoji to\'plami', isActive: false, sort: 91 },
  ];
  await db.insert(schema.shopItems).values(items).onConflictDoNothing();
  // Sotuvdan olingan eski boostlar: o'chiriladi va sotib olganlarga tanga qaytariladi (bir marta)
  await db.update(schema.shopItems).set({ isActive: false }).where(inArray(schema.shopItems.id, RETIRED.map((r) => r.id)));
  for (const r of RETIRED) {
    const owners = await db.select().from(schema.userItems).where(and(eq(schema.userItems.itemId, r.id), gt(schema.userItems.quantity, 0)));
    for (const o of owners) {
      await changeCoins({ userId: o.userId, amount: r.price * o.quantity, reason: 'refund', refType: 'shop_item', refId: r.id, idempotencyKey: `retire:${r.id}:${o.userId}` });
      await db.update(schema.userItems).set({ quantity: 0 }).where(and(eq(schema.userItems.userId, o.userId), eq(schema.userItems.itemId, r.id)));
    }
  }
}

const RETIRED = [{ id: 'boost_5050', price: 50 }, { id: 'boost_freeze', price: 70 }];

if (import.meta.url === `file://${process.argv[1]}`) {
  seedIfEmpty().then(() => { console.log('✅ Seed bajarildi'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
}
