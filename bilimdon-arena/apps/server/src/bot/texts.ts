/** Bot matnlari va buyruqlar menyusi — bir joyda */
import { SUPPORT_USERNAME } from '@bilimdon/shared';

export const START_TEXT = (name: string) =>
  `Assalomu alaykum, <b>${name}</b>! 👋\n\n` +
  `<b>Bilimdon Arena</b> — guruhingiz bilan bellashadigan intellektual o'yinlar.\n\n` +
  `🧠 Guruhda: /quiz, /bayroq, /matematika, /soz, /maqol, /emoji\n` +
  `♟️ Duel (Mini App): /shaxmat, /xo\n🪓 Arkada: /bolta\n` +
  `🎤 So'z o'yinlari: /soztop, /zanjir · ⚫ /shashka · 🎱 /billiard\n` +
  `🏆 Reyting: /reyting, /liga · 📅 Kunlik so'z: /kunlik\n⭐ Premium va tangalar: /premium\n💬 Savol va takliflar: /yordam`;

export const HELP_TEXT =
  `<b>Guruh o'yinlari</b> (10 raund, 4 variantli tugmalar)\n` +
  `/quiz — 1000+ savolli viktorina: guruh mavzuga ovoz beradi\n   <i>yoki darhol: /quiz oson · ortacha · qiyin · uzbekiston · tarix · geografiya · fan · biologiya · matematika · adabiyot · texnologiya · sport · umumiy</i>\n` +
  `/bayroq — 195 davlat bayrog'i\n/matematika — 20 misol, qiyinlashib boradi\n` +
  `/soz — aralash harflardan so'z (javobni chatga yozing)\n/maqol — maqolni davom ettiring\n/emoji — emoji topishmoqlar\n/mytest &lt;kod&gt; — o'zingiz tuzgan test\n\n` +
  `<b>Navbatli so'z o'yinlari</b>\n/soztop — boshlovchi so'zni aytmasdan tushuntiradi, topgan keyingi boshlovchi\n/zanjir — oxirgi harfga so'z: javob bermagan chiqib ketadi\n\n` +
  `<b>Mini App</b>\n/shaxmat, /shashka, /billiard, /xo — guruhga chaqiruv: birinchi qo'shilgan raqib bo'ladi\n/bolta — arkada o'yini\n/kunlik — kunlik so'z\n\n` +
  `⏱ Har savolga 3 soniya. Guruhda bir vaqtda bitta o'yin.\n<b>Reyting</b>: /reyting — guruhda: guruh reytingi; botda: umumiy reyting · /liga — guruhlar ligasi\n/stop — o'yinni to'xtatish (guruh admini)\n/guruh — guruh obunasi holati\n\n💬 Savol, taklif yoki muammo: @${SUPPORT_USERNAME} (/yordam)`;

export const BOT_COMMANDS = [
  { command: 'quiz', description: 'Viktorina (1000+ savol)' },
  { command: 'bayroq', description: 'Bayroqni top' },
  { command: 'matematika', description: '20 misol, qiyinlashib boradi' },
  { command: 'soz', description: "So'z o'yini" },
  { command: 'maqol', description: 'Maqolni davom ettir' },
  { command: 'emoji', description: 'Emoji topishmoq' },
  { command: 'soztop', description: "So'z top — tushuntir, guruh topsin" },
  { command: 'zanjir', description: "So'z zanjiri — oxirgi harfga so'z" },
  { command: 'shaxmat', description: 'Shaxmat dueli (Mini App)' },
  { command: 'xo', description: 'X-O dueli (Mini App)' },
  { command: 'shashka', description: 'Shashka dueli (Mini App)' },
  { command: 'billiard', description: 'Billiard dueli (Mini App)' },
  { command: 'bolta', description: 'Bolta — arkada o\'yini' },
  { command: 'turnir', description: 'Turnirlar' },
  { command: 'reyting', description: 'Guruh / umumiy reyting' },
  { command: 'liga', description: 'Guruhlar ligasi' },
  { command: 'kunlik', description: "Kunlik so'z" },
  { command: 'help', description: "Buyruqlar ro'yxati" },
  { command: 'yordam', description: "Qo'llab-quvvatlash (support)" },
  { command: 'guruh', description: 'Guruh obunasi holati' },
  { command: 'stop', description: "O'yinni to'xtatish" },
];
