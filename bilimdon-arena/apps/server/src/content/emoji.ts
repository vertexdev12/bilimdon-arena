/** Emoji topishmoqlari. Qator: "emoji | javob | noto'g'ri1 | noto'g'ri2 | noto'g'ri3" */
import { shuffle, toChoice, type Rnd } from './random';

const DATA = `
☀️🌻 | Kungaboqar | Lola | Atirgul | Moychechak
🐝🍯 | Asal | Shakar | Murabbo | Sut
🌧️🌈 | Kamalak | Chaqmoq | Bulut | Shamol
❄️⛄ | Qorbobo | Qorqiz | Qish | Muzqaymoq
🍚🥕🥩 | Palov | Manti | Lag'mon | Sho'rva
🔥🍖 | Shashlik | Somsa | Kabob | Norin
📚🏫 | Maktab | Kutubxona | Universitet | Bog'cha
✈️🌍 | Sayohat | Uchuvchi | Aeroport | Bulut
⚽🥅 | Gol | Penalti | Hakam | Stadion
🏆🥇 | Chempion | Kumush | Hakam | Musobaqa
🌙⭐ | Tun | Tong | Kun | Shom
🎂🎉 | Tug'ilgan kun | To'y | Navro'z | Yangi yil
💍👰 | To'y | Bayram | Mehmon | Sovg'a
🧠💡 | G'oya | Bilim | Kitob | Tush
⏰😴 | Uyqu | Tong | Nonushta | Dam olish
🌱🌳 | O'sish | Kesish | Gul | Bog'
🦁👑 | Sher | Yo'lbars | Ayiq | Bo'ri
🐫🏜️ | Tuya | Ot | Eshak | Fil
🍉☀️ | Yoz | Qish | Kuz | Bahor
🍂🍁 | Kuz | Bahor | Yoz | Qish
🌷🌸 | Bahor | Kuz | Qish | Yoz
👨‍🍳🍲 | Oshpaz | Shifokor | Haydovchi | Rassom
👨‍⚕️💉 | Shifokor | Oshpaz | Uchuvchi | Muhandis
👨‍🏫📖 | O'qituvchi | Talaba | Jurnalist | Shoir
👮🚓 | Politsiya | Shifokor | O't o'chiruvchi | Haydovchi
🚒🔥 | O't o'chiruvchi | Politsiya | Tez yordam | Quruvchi
🎨🖌️ | Rassom | Shoir | Bastakor | Haykaltarosh
🎵🎤 | Qo'shiqchi | Rassom | Raqqosa | Aktyor
🌊🏄 | To'lqin | Yomg'ir | Daryo | Qum
🏔️🧗 | Alpinizm | Suzish | Chang'i | Yugurish
🍞🧈 | Non va sariyog' | Non va asal | Sut va shakar | Choy va non
🫖🍵 | Choy | Qahva | Sharbat | Kompot
🌹❤️ | Muhabbat | Do'stlik | Hasad | G'azab
🤝🙂 | Do'stlik | Janjal | Musobaqa | Uyqu
💰🏦 | Bank | Do'kon | Bozor | Maktab
🧵🪡 | Tikuvchilik | Duradgorlik | Kulolchilik | Temirchilik
🏺🎨 | Kulolchilik | Zardo'zlik | Pichoqchilik | Gilamdo'zlik
📱💬 | Xabar | Qo'ng'iroq | Rasm | O'yin
🚀🌕 | Kosmos | Samolyot | Okean | Cho'l
🐟🎣 | Baliq ovi | Ovchilik | Suzish | Dengiz
🦉🌙 | Boyqush | Qarg'a | Burgut | Laylak
🐧❄️ | Pingvin | Ayiq | Tuya | Kenguru
`;

export interface EmojiRiddle { emoji: string; answer: string; wrong: string[] }
export const EMOJI_RIDDLES: EmojiRiddle[] = DATA.trim().split('\n').map((l) => {
  const [emoji, answer, ...wrong] = l.split('|').map((s) => s.trim()) as [string, string, ...string[]];
  return { emoji, answer, wrong };
});

export function emojiQuestions(n = 10, rnd: Rnd = Math.random) {
  return shuffle(EMOJI_RIDDLES, rnd).slice(0, n).map((r) => ({ riddle: r, ...toChoice(r.answer, r.wrong, rnd) }));
}
