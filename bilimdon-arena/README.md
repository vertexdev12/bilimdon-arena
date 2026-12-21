# Bilimdon Arena

Telegram uchun **group-first** gibrid platforma: tezkor intellektual o'yinlar guruh chatining o'zida, vizual va stol o'yinlari esa Mini App'da — shu guruh sessiyasiga ulangan holda. Reklamasiz; monetizatsiya Telegram Stars orqali.

| Qatlam | Nima qiladi |
| --- | --- |
| **Bot** (grammY) | `/quiz`, `/bayroq`, `/soz`, `/maqol` guruhda; `/shaxmat`, `/xo` — Mini App'ga havola; majburiy obuna; Stars to'lovlari; admin buyruqlari |
| **REST API** (Fastify) | profil, reytinglar, kunlik so'z, do'kon, Stars invoice, referal, UGC testlar, admin |
| **WebSocket** | shaxmat va X-O real vaqtda, server avtoritativ, kuzatuvchi rejimi |
| **Mini App** (React + Vite) | 5 bo'lim: Asosiy, O'yinlar, Guruhlar, Reyting, Do'kon |
| **DB** (PostgreSQL + Drizzle) | 21 jadval, SQL migratsiya: `apps/server/drizzle/0000_init.sql` |

Batafsil arxitektura, oqimlar va bosqichlar: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Tez ishga tushirish (lokal, Docker'siz)

```bash
npm install
cp .env.example .env      # BOT_TOKEN, BOT_USERNAME, ADMIN_IDS ni to'ldiring
npm run dev:server        # PGlite (fayldagi Postgres) bilan, migratsiya + seed avtomatik
npm run dev:webapp        # http://localhost:5173
```

`VITE_API_URL` bo'sh bo'lsa Mini App **demo rejimda** ishlaydi (namunaviy ma'lumotlar, bot bilan X-O va shaxmat, kunlik so'z).

Telegram'siz backend bilan sinash: serverda `ALLOW_DEV_AUTH=true`, webapp'da `VITE_DEV_AUTH=dev:1:Ali`. **Production'da hech qachon yoqmang** — server bunga yo'l qo'ymaydi.

## Testlar

```bash
npm test          # 18 ta test: initData HMAC, referal anti-cheat, Stars idempotentligi, X-O sessiya, Wordle
npm run typecheck
```

## Deploy

- **Mini App (statik)** → Vercel: repo ildizidan import qiling (`vercel.json` build buyrug'i va `apps/webapp/dist` ni o'zi beradi), env: `VITE_API_URL`, `VITE_WS_URL`, `VITE_BOT_USERNAME`, `VITE_MINIAPP_SHORT_NAME`.
- **Server (bot + API + WebSocket)** → doimiy ishlaydigan Node hosting (Railway, Render, Fly.io, VPS): `apps/server/Dockerfile`. Vercel Functions WebSocket'ni ushlab turmaydi va polling botni ishlata olmaydi, shuning uchun server Vercel'ga qo'yilmaydi.
- **DB** → har qanday PostgreSQL (Supabase, Neon, Railway). `DATABASE_URL=postgres://...`

BotFather'da: `/newapp` (short name = `MINIAPP_SHORT_NAME`, URL = Vercel manzili), `/setjoingroups` yoqilgan, guruhda matnli javoblarni o'qish uchun `/setprivacy` → **Disable** (so'z o'yini uchun shart). Majburiy obuna kanallarida bot **admin** bo'lishi kerak.
