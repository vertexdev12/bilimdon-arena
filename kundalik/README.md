# Kundalik

Telefon uchun shaxsiy kundalik: kunlik yozuvlar, bir yillik mashq dasturi, eslatmalar, sayohat va maqsadlar. Internetsiz ishlaydi. Bilimdon Arena bilan bog'liq emas, alohida loyiha.

- `app/` – interfeys (kutubxonasiz HTML/CSS/JS). `logic.js` – sana va takrorlanish mantig'i.
- `android/` – WebView qobig'i: faylga saqlash, bildirishnomalar, zaxira fayli.
- `android/build.sh` – APK yig'ish: `KEYSTORE=/yo'l/kundalik.jks android/build.sh`. Kalit repoga qo'yilmaydi. Boshqa kalit bilan yig'ilgan APK eskisining ustiga o'rnatilmaydi. Har yangilanishda `versionCode` ni oshiring.

Testlar: `node --test test/logic.test.js`, `test/recur.sh` (Java va JS hisobini solishtiradi), `node test/ui.js` (Playwright).
