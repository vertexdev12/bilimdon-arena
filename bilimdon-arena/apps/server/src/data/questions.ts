/** Boshlang'ich (seed) savollar. Keyinchalik admin panel / UGC orqali DB'da kengayadi. */
export interface McQuestion { text: string; options: string[]; correct: number; explanation?: string }

export const TARIX: McQuestion[] = [
  { text: 'Amir Temur qaysi yilda tug\'ilgan?', options: ['1336', '1370', '1405', '1299'], correct: 0 },
  { text: 'Mirzo Ulug\'bek rasadxonasi qaysi shaharda joylashgan?', options: ['Buxoro', 'Samarqand', 'Xiva', 'Termiz'], correct: 1 },
  { text: 'O\'zbekiston mustaqilligi qaysi yilda e\'lon qilingan?', options: ['1989', '1990', '1991', '1992'], correct: 2 },
  { text: '"Boburnoma" asarining muallifi kim?', options: ['Alisher Navoiy', 'Zahiriddin Muhammad Bobur', 'Mirzo Ulug\'bek', 'Abdulla Qodiriy'], correct: 1 },
  { text: 'Algebra fanining asoschilaridan biri hisoblangan olim kim?', options: ['Al-Xorazmiy', 'Al-Beruniy', 'Ibn Sino', 'Al-Farg\'oniy'], correct: 0 },
  { text: '"Tib qonunlari" asarining muallifi kim?', options: ['Al-Beruniy', 'Ibn Sino', 'Al-Xorazmiy', 'Imom Buxoriy'], correct: 1 },
  { text: '"Xamsa" asarining muallifi kim?', options: ['Bobur', 'Lutfiy', 'Alisher Navoiy', 'Mashrab'], correct: 2 },
  { text: 'O\'zbekiston Respublikasi Konstitutsiyasi qachon qabul qilingan?', options: ['1991-yil 31-avgust', '1992-yil 8-dekabr', '1993-yil 1-sentabr', '1995-yil 8-dekabr'], correct: 1 },
  { text: 'Temuriylar davlatining poytaxti qaysi shahar bo\'lgan?', options: ['Samarqand', 'Toshkent', 'Qo\'qon', 'Xiva'], correct: 0 },
  { text: 'Ikkinchi jahon urushi qaysi yilda tugagan?', options: ['1941', '1943', '1945', '1949'], correct: 2 },
  { text: 'Bobur Hindistonda qaysi sulolaga asos solgan?', options: ['Boburiylar', 'Shayboniylar', 'Ashtarxoniylar', 'Mang\'itlar'], correct: 0 },
];

export const GEOGRAFIYA: McQuestion[] = [
  { text: 'O\'zbekistonning poytaxti qaysi shahar?', options: ['Samarqand', 'Toshkent', 'Buxoro', 'Namangan'], correct: 1 },
  { text: 'Quyidagilardan qaysi biri O\'zbekiston bilan chegaradosh EMAS?', options: ['Qozog\'iston', 'Afg\'oniston', 'Rossiya', 'Turkmaniston'], correct: 2 },
  { text: 'O\'zbekistonda nechta viloyat bor?', options: ['10', '12', '13', '14'], correct: 1, explanation: '12 viloyat, Qoraqalpog\'iston Respublikasi va Toshkent shahri' },
  { text: 'Dunyodagi eng baland cho\'qqi qaysi?', options: ['K2', 'Elbrus', 'Everest', 'Kilimanjaro'], correct: 2 },
  { text: 'Orol dengizi qaysi ikki davlat hududida joylashgan?', options: ['O\'zbekiston va Qozog\'iston', 'O\'zbekiston va Turkmaniston', 'Qozog\'iston va Rossiya', 'Tojikiston va Qirg\'iziston'], correct: 0 },
  { text: 'Dunyodagi eng katta okean qaysi?', options: ['Atlantika', 'Hind', 'Shimoliy Muz', 'Tinch'], correct: 3 },
  { text: 'O\'zbekiston nechta davlat bilan chegaradosh?', options: ['3', '4', '5', '6'], correct: 2 },
];

/** Bayroqlar: emoji + o'zbekcha nom */
export const FLAGS: [string, string][] = [
  ['🇺🇿', 'O\'zbekiston'], ['🇰🇿', 'Qozog\'iston'], ['🇰🇬', 'Qirg\'iziston'], ['🇹🇯', 'Tojikiston'], ['🇹🇲', 'Turkmaniston'],
  ['🇦🇫', 'Afg\'oniston'], ['🇹🇷', 'Turkiya'], ['🇦🇿', 'Ozarbayjon'], ['🇷🇺', 'Rossiya'], ['🇨🇳', 'Xitoy'],
  ['🇯🇵', 'Yaponiya'], ['🇰🇷', 'Janubiy Koreya'], ['🇮🇳', 'Hindiston'], ['🇵🇰', 'Pokiston'], ['🇸🇦', 'Saudiya Arabistoni'],
  ['🇦🇪', 'BAA'], ['🇪🇬', 'Misr'], ['🇩🇪', 'Germaniya'], ['🇫🇷', 'Fransiya'], ['🇮🇹', 'Italiya'],
  ['🇪🇸', 'Ispaniya'], ['🇬🇧', 'Buyuk Britaniya'], ['🇺🇸', 'AQSh'], ['🇨🇦', 'Kanada'], ['🇧🇷', 'Braziliya'],
  ['🇦🇷', 'Argentina'], ['🇲🇽', 'Meksika'], ['🇦🇺', 'Avstraliya'], ['🇺🇦', 'Ukraina'], ['🇵🇱', 'Polsha'],
  ['🇳🇱', 'Niderlandiya'], ['🇧🇪', 'Belgiya'], ['🇨🇭', 'Shveytsariya'], ['🇸🇪', 'Shvetsiya'], ['🇳🇴', 'Norvegiya'],
  ['🇫🇮', 'Finlandiya'], ['🇵🇹', 'Portugaliya'], ['🇬🇷', 'Gretsiya'], ['🇮🇷', 'Eron'], ['🇮🇩', 'Indoneziya'],
];

/** Maqollar: [boshi, davomi] */
export const MAQOLLAR: [string, string][] = [
  ['Bir yigitga', 'yetmish hunar oz'],
  ['Ko\'z qo\'rqoq,', 'qo\'l botir'],
  ['Birlashgan o\'zar,', 'birlashmagan to\'zar'],
  ['Ilm olish —', 'igna bilan quduq qazish'],
  ['Yaxshi gap bilan', 'ilon inidan chiqar'],
  ['Sabr tagi —', 'sariq oltin'],
  ['Mehnatning tagi —', 'rohat'],
  ['Do\'st achitib gapirar,', 'dushman kuldirib'],
];

/** Guruhdagi "So'z o'yini" uchun so'zlar (har xil uzunlikda) */
export const SCRAMBLE_WORDS = [
  'kitob', 'maktab', 'o\'qituvchi', 'kompyuter', 'samolyot', 'daraxt', 'quyosh', 'yulduz', 'tarvuz', 'qovun',
  'shahar', 'qishloq', 'daryo', 'tog\'', 'bahor', 'kuz', 'qish', 'yoz', 'do\'stlik', 'bilim',
  'mustaqillik', 'vatan', 'oila', 'g\'alaba', 'kutubxona', 'telefon', 'futbol', 'shaxmat', 'olma', 'uzum',
];
