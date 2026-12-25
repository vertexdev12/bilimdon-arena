# So'z zanjiri lug'ati

So'z zanjiri o'yinida so'zlarni tekshirish uchun ro'yxatlar (jami ~106 ming so'z). Fayllar
`scripts/build-dictionary.ts` bilan yig'ilgan; lotin yozuviga avtomatik o'girilgan.

| Fayl | Mazmuni | Manba | Litsenziya |
|---|---|---|---|
| `uz-dictionary.txt` | ~30 ming so'z (lug'at shaklida) | https://github.com/kaharjan/uzb-dict-words | GNU GPL v3.0 |
| `uz-words-extra.txt` | ~64 ming qo'shimcha so'z | https://github.com/u2b3k/uz-hunspell (`uz_UZ.dic`, faqat kichik harfli so'zlar) va https://github.com/kodchi/uzbek-words (kirill yozuvidan o'girilgan) | GNU GPL v3.0 / GNU GPL v2.0 |
| `uz-names.txt` | ~12 ming ism va joy nomi | https://github.com/Lochinbekov/uzbek-names (ismlar), davlat/poytaxt nomlari (`src/content/countries.ts`), O'zbekiston viloyat va shaharlari | MIT (ismlar) |

GPL litsenziyalari matni: https://www.gnu.org/licenses/ . Har bir fayl o'z manbasining litsenziya shartlariga bo'ysunadi.

Lug'atda yo'q so'zlarni admin paneldan qo'shish mumkin; o'yinchilar aytgan, lug'atda topilmagan so'zlar
admin panelda "Lug'atda topilmagan so'zlar" ro'yxatiga tushadi (ular bazada saqlanadi, bu fayllar o'zgarmaydi).
