# Bilimdon Arena — arxitektura

## 1. Texnologik stek va papkalar

| Soha | Tanlov | Nega |
| --- | --- | --- |
| Til | TypeScript (hamma joyda) | bitta `shared` paket: o'yin qoidalari, protokol, ball hisoblash server va klientda bir xil |
| Bot | grammY | Bot API'ni to'liq qamraydi, polling/webhook, Stars |
| HTTP + WS | Fastify 5 + @fastify/websocket | tez, bitta port: REST + WS + webhook |
| DB | PostgreSQL + Drizzle ORM | toza SQL migratsiyalar, binar engine yo'q; lokal uchun PGlite |
| Real-time qoidalar | chess.js + o'z dvigatellar | server avtoritativ |
| Mini App | React 19 + Vite | engil, Telegram WebApp SDK bilan to'g'ridan-to'g'ri |
| Test | Vitest | birlik + integratsion (PGlite xotirada) |

```
bilimdon/
├─ packages/shared/src/        # server va webapp uchun umumiy
│  ├─ games/registry.ts        # O'YINLAR KATALOGI — yagona manba (23 o'yin, 3 toifa)
│  ├─ games/xo.ts, wordle.ts   # sof dvigatellar
│  ├─ protocol.ts              # WebSocket xabarlari
│  ├─ scoring.ts               # speed bonus, tanga, Elo
│  ├─ referral.ts              # anti-cheat qoidasi
│  ├─ startParam.ts            # s_<id> | r_<id> | q_<kod> | d
│  └─ text.ts                  # o', g' apostrof normallashtirish, o'zbek harflari
├─ apps/server/
│  ├─ drizzle/0000_init.sql    # SQL sxema (generatsiya qilingan)
│  └─ src/
│     ├─ config/env.ts         # .env validatsiyasi (zod), production himoyalari
│     ├─ db/schema.ts          # ORM sxema, migrate.ts, seed.ts
│     ├─ auth/initData.ts      # HMAC-SHA256 tekshiruv
│     ├─ api/                  # REST (routes.ts), auth.ts
│     ├─ bot/                  # bot.ts, texts.ts, rounds/ (raund dvigateli), games/ (har o'yin alohida modul)
│     ├─ realtime/             # rooms.ts, ws.ts, games/{xo,chess}.ts — adapterlar
│     ├─ modules/              # subscription, coins, referral, payments, leaderboard, sessions, daily, users, settings
│     └─ content/              # 195 davlat, 1000+ viktorina savoli, matematika, so'zlar, maqollar, emoji
└─ apps/webapp/src/
   ├─ lib/                     # telegram.ts (SDK), api.ts, demo.ts, useSession.ts
   ├─ screens/                 # Home, Games, Groups, Leaderboard, Shop
   ├─ games/                   # DailyWord, XoBoard, ChessBoard, GameView
   └─ components/              # BottomNav, Emblem, SubscriptionGate
```

### Yangi o'yin qo'shish (modul)
1. `shared/games/registry.ts` ga yozuv (`status: 'beta'` → `'live'`).
2. Chat o'yini bo'lsa: `bot/games/<o'yin>.ts` (`ChatGame.build` → raundlar) va `bot/games/index.ts` ro'yxatiga qo'shish. Buyruqlar registry'dan olinadi. O'yinni olib tashlash — ro'yxatdan chiqarish.
3. Real-time stol o'yini bo'lsa: `realtime/games/<slug>.ts` da `RealtimeGame` interfeysi (`init`, `applyMove`, `outcome`, `checkTimeout`, `publicState`) va `realtime/games/index.ts` ga qo'shish. Xonalar, taymer, kuzatuvchilar, natijani guruhga chiqarish, reyting va referal — avtomatik.
4. Webapp'da taxta komponenti va `GameView.tsx` da ulash.

## 2. Ma'lumotlar bazasi

To'liq SQL: [`apps/server/drizzle/0000_init.sql`](../apps/server/drizzle/0000_init.sql). ORM: [`apps/server/src/db/schema.ts`](../apps/server/src/db/schema.ts).

| Jadval | Maqsad |
| --- | --- |
| `users` | Telegram ID = PK, tanga, XP/daraja, Elo (shaxmat/xo), streak, ilova Premium muddati, `referred_by` |
| `groups`, `group_members` | guruhlar va a'zolarning guruhdagi ballari |
| `mandatory_channels` | majburiy kanallar (servisda max 2 faol) |
| `app_settings` | admin sozlamalari (obuna on/off, Premium istisno, iqtisod) |
| `game_types` | katalog + admin override (yoqish/o'chirish) |
| `game_sessions`, `session_players` | har bir o'yin sessiyasi (`id` = start_param), natija, `end_reason` |
| `chess_games` | FEN, PGN, soatlar, natija |
| `quizzes`, `questions` | tizim va UGC testlar |
| `user_custom_quizzes` | UGC egasi va ruxsat etilgan guruh |
| `tournaments`, `tournament_entries` | vaqtli turnir, Daily Challenge, homiy brendlash, boost ruxsati |
| `coin_transactions` | balans ledger'i, `idempotency_key` UNIQUE |
| `payments` | Stars to'lovlari, `telegram_charge_id` UNIQUE |
| `shop_items`, `user_items` | do'kon (umumiy + o'yinga xos), inventar |
| `referrals` | pending/qualified, o'yinlar soni va soniyalar |
| `leaderboards` | universal reyting: global, haftalik, o'yin, guruh MVP, guruhlar ligasi |
| `daily_progress` | kunlik so'z urinishlari, o'yinlar, kunlik tanga limiti |

## 3. Asosiy oqimlar

### Majburiy obuna
```
foydalanuvchi ──/start yoki /quiz──▶ bot.gate()
                                      │ settings.subscription.enabled?  yo'q ─▶ o'yin
                                      │ Telegram Premium / ilova Premium istisno? ─▶ o'yin
                                      ▼
                         getChatMember(kanal, user) [kesh: +5 daq / −20 s]
                                      │ hammasiga a'zo ─▶ o'yin
                                      ▼
                   "Kanalga o'tish" + "Obunani tekshirish" (callback sub:check, force)
Mini App: GET /api/me → subscription.missing → SubscriptionGate → POST /api/subscription/check
```
- Kanallar soni servisda **2 ta** bilan cheklangan (`MAX_MANDATORY_CHANNELS`).
- Guruhlarda tekshirish alohida sozlama (`checkInGroups`) — guruhni spam qilmaslik uchun standart o'chiq.
- Bot kanalda admin bo'lmasa `getChatMember` xato beradi — foydalanuvchi bloklanmaydi, log'ga ogohlantirish yoziladi; `/kanal_qosh` buni oldindan tekshiradi.

### Guruhdan Mini App o'yini (`/shaxmat`, `/xo`)
```
guruh: /shaxmat
  └▶ createSession(chatId) → game_sessions(id="aB3x..", status=waiting)
  └▶ bot: "O'yinni ochish" URL tugmasi → https://t.me/<bot>/<app>?startapp=s_aB3x..
        (guruhlarda web_app tugmasi ishlamaydi, shuning uchun Mini App direct link)
Mini App ochiladi: initData.start_param = "s_aB3x.."
  └▶ GET /api/me (initData HMAC tekshiriladi) → GET /api/sessions/:id
  └▶ WS /ws?initData=...  → {t:'join'} → 1-o'yinchi seat 0, 2-o'yinchi seat 1, qolganlar kuzatuvchi
  └▶ {t:'move'} → RoomManager: navbat/qoida/soat SERVERDA tekshiriladi → snapshot hammaga
  └▶ mat / pat / taslim / vaqt / kelishilgan durang
        └▶ finishRealtimeSession: DB, Elo, ballar, guruhlar ligasi, tangalar, referal progress
        └▶ bot guruhga natija: "🏆 Shaxmat: Ali vs Vali — G'olib: Ali" (asl xabarga reply)
```

### Guruh chatidagi tezkor o'yinlar
`bot/rounds/engine.ts`: raund → 4 variantli inline tugmalar (`q:<token>:<raund>:<variant>`, har kim bir marta) → taymer (bayroq/viktorina 15 s, qiyin savol 20 s, matematika 10 s, so'z 30 s) → vaqt tugagach xabar tahrirlanadi: to'g'ri javob, ✅ kim topdi (vaqti bilan), ❌ kim adashdi (tanlovi bilan) → 10 (matematikada 20) raunddan keyin 🥇🥈🥉 va qolganlar to'g'ri javoblar soni bo'yicha. Ball: har to'g'ri javob 10, podium bonusi 15/10/5; teng bo'lsa tezroq javob bergan yuqorida. `rewardChatGame` → reyting, liga, kunlik limitli tanga, referal. Holat xotirada (server qayta ishga tushsa faol o'yin tugaydi).

Bolta (arkada): `shared/games/bolta.ts` — deterministik simulyatsiya. Server `POST /api/arcade/bolta/start` da seed beradi, mijoz bosishlarni (`[ms, 0|1]`) `finish` ga yuboradi, server qayta o'ynab ochkoni hisoblaydi (tez bosish, vaqt mos kelmasligi rad etiladi), rekord `game_best` reytingiga yoziladi.

## 4. MVP'ni bosqichma-bosqich ishga tushirish

| Bosqich | Tarkib | Holat |
| --- | --- | --- |
| **0. MVP** | `/quiz` (tarix, matematika, geografiya), `/bayroq`, `/soz`, kunlik so'z, `/shaxmat`, `/xo`, majburiy obuna, Guruhlar ligasi, reytinglar, do'kon, Stars, anti-cheat referal | ushbu kodda |
| 1 | `/maqol` (beta), UGC testlar UI, turnir jadvali UI, admin veb-panel | backend tayyor, UI qisman |
| 2 | Matematika sprint 1v1, Viloyatlar (rasmli), Shashka, Quoridor | `RealtimeGame` adapterlari |
| 3 | Ludo, UNO, Karta, Jumanji | yashirin holat uchun `publicState` per-player kengaytmasi |
| 4 | Arkada (Penalti, Nishon, Bomba, Stol tennisi...) | klient fizikasi + server tomonda natija tekshiruvi |
| 5 | Masshtab: Redis pub/sub (xonalar), BullMQ (taymerlar), bir nechta instans | — |

## 5. Telegram Stars va referal

**Stars:** `modules/payments.ts`
1. Mini App: `POST /api/payments/invoice {sku}` → `createInvoiceLink(currency: 'XTR', provider_token: '')` → `WebApp.openInvoice(link)`. Chatda: `/premium`, `/tanga` → `sendInvoice`.
2. Premium — `subscription_period: 2592000` (30 kun) bilan oylik obuna.
3. `pre_checkout_query` → `validatePreCheckout`: valyuta XTR, to'lovchi = payload egasi, narx o'zgarmagan.
4. `successful_payment` → `fulfillPayment`: `payments.telegram_charge_id` UNIQUE + `coin_transactions.idempotency_key` — takroriy update ikki marta bermaydi.
5. Qaytarish: `refundPayment` (`refundStarPayment`).

**Anti-cheat referal:** `shared/referral.ts` + `modules/referral.ts`
- Faqat **yangi** foydalanuvchi (birinchi kirish) referal bo'la oladi; o'zini taklif qilish va A↔B sikli rad etiladi.
- Har bir yakunlangan o'yin: `end_reason` `normal` yoki `draw_agreed` va davomiyligi ≥ 20 s bo'lsa hisoblanadi; **taslim, vaqt tugashi, tashlab ketish hisoblanmaydi**; bitta o'yindan ko'pi bilan 10 daqiqa.
- `≥ 3 o'yin` va `≥ 180 s` → shartli UPDATE (`status = 'pending'` bo'lsagina) — parallel so'rovlarda bonus bir marta.
- Milestone: 3 do'st — sandiq + emoji + 1 kun Premium; 5 do'st — 3 kun Premium.

## 6. Xavfsizlik

- Har bir REST so'rovi `Authorization: tma <initData>`; WS — `?initData=`. HMAC-SHA256 (`WebAppData` kaliti), `timingSafeEqual`, `auth_date` muddati.
- Ballar, tangalar, reyting, natijalar, referal faqat serverda hisoblanadi; klient faqat niyat (yurish, javob) yuboradi.
- Kunlik so'z javobi klientga urinishlar tugaguncha yuborilmaydi.
- Balans faqat `changeCoins` orqali: atomar UPDATE `coins >= narx` sharti bilan + ledger.
- `.env` kodga yozilmaydi; production'da `BOT_TOKEN` majburiy, `ALLOW_DEV_AUTH` taqiqlangan.
- WS: xabar hajmi 16 KB, oddiy rate-limit; webhook `secret_token` bilan.

## 7. Ma'lum cheklovlar (MVP)

- Xonalar va chat o'yinlari xotirada — bitta server instansi. Ko'p instans uchun Redis kerak.
- Kunlik so'z ro'yxati 30 ta so'z; taxminlar lug'at bilan tekshirilmaydi (faqat 5 harf shakli).
- Stars qaytarilganda berilgan tangalar avtomatik yechib olinmaydi — `refundPayment`ga qo'shish kerak.
- Admin veb-panel yo'q: admin bot buyruqlari (`/admin`, `/obuna`, `/kanal_qosh`...) va `/api/admin/*` REST.
