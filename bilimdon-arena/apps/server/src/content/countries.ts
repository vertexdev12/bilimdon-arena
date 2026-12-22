/**
 * Dunyo davlatlari: BMT a'zolari (193) + Vatikan + Falastin = 195.
 * Bayroq o'yini va viktorinadagi poytaxt / qit'a savollari shu ro'yxatdan yasaladi.
 *
 * Qator formati:  KOD|Nomi|Poytaxti|Qit'a|Daraja|Belgilar
 *   Poytaxt "-"  — poytaxt savoli berilmaydi (bahsli yoki davlat nomi bilan bir xil).
 *   Daraja 1..3  — 1: hamma biladi, 2: o'rtacha, 3: kam ma'lum (savol qiyinligi shundan).
 *   Belgilar "x" — qit'a savoli berilmaydi (ikki qit'ada joylashgan davlat).
 */
export type Continent = 'AS' | 'EU' | 'AF' | 'NA' | 'SA' | 'OC';
export const CONTINENT_NAMES: Record<Continent, string> = {
  AS: 'Osiyo', EU: 'Yevropa', AF: 'Afrika', NA: 'Shimoliy Amerika', SA: 'Janubiy Amerika', OC: 'Avstraliya va Okeaniya',
};

export interface Country {
  code: string;
  name: string;
  capital: string | null;
  continent: Continent;
  tier: 1 | 2 | 3;
  noContinentQuestion: boolean;
  /** 🇺🇿 — ISO koddan yasaladi */
  emoji: string;
}

const DATA = `
AF|Afg'oniston|Kobul|AS|1|
AL|Albaniya|Tirana|EU|2|
DZ|Jazoir|Jazoir|AF|2|
AD|Andorra|Andorra-la-Velya|EU|3|
AO|Angola|Luanda|AF|3|
AG|Antigua va Barbuda|Sent-Jons|NA|3|
AR|Argentina|Buenos-Ayres|SA|1|
AM|Armaniston|Yerevan|AS|1|x
AU|Avstraliya|Kanberra|OC|1|
AT|Avstriya|Vena|EU|1|
AZ|Ozarbayjon|Boku|AS|1|x
BS|Bagama orollari|Nassau|NA|3|
BH|Bahrayn|Manama|AS|2|
BD|Bangladesh|Dakka|AS|2|
BB|Barbados|Bridjtaun|NA|3|
BY|Belarus|Minsk|EU|1|
BE|Belgiya|Bryussel|EU|1|
BZ|Beliz|Belmopan|NA|3|
BJ|Benin|Porto-Novo|AF|3|
BT|Butan|Thimphu|AS|3|
BO|Boliviya|-|SA|2|
BA|Bosniya va Gersegovina|Sarayevo|EU|2|
BW|Botsvana|Gaborone|AF|3|
BR|Braziliya|-|SA|1|
BN|Bruney|Bandar-Seri-Begavan|AS|3|
BG|Bolgariya|Sofiya|EU|2|
BF|Burkina-Faso|Uagadugu|AF|3|
BI|Burundi|Gitega|AF|3|
CV|Kabo-Verde|Praya|AF|3|
KH|Kambodja|Pnompen|AS|2|
CM|Kamerun|Yaunde|AF|2|
CA|Kanada|Ottava|NA|1|
CF|Markaziy Afrika Respublikasi|Bangi|AF|3|
TD|Chad|Njamena|AF|3|
CL|Chili|Santyago|SA|2|
CN|Xitoy|Pekin|AS|1|
CO|Kolumbiya|Bogota|SA|2|
KM|Komor orollari|Moroni|AF|3|
CG|Kongo Respublikasi|Brazzavil|AF|3|
CD|Kongo Demokratik Respublikasi|Kinshasa|AF|2|
CR|Kosta-Rika|San-Xose|NA|2|
CI|Kot-d'Ivuar|Yamusukro|AF|3|
HR|Xorvatiya|Zagreb|EU|2|
CU|Kuba|Gavana|NA|1|
CY|Kipr|Nikosiya|EU|2|x
CZ|Chexiya|Praga|EU|1|
DK|Daniya|Kopengagen|EU|1|
DJ|Jibuti|-|AF|3|
DM|Dominika|Rozo|NA|3|
DO|Dominikan Respublikasi|Santo-Domingo|NA|3|
EC|Ekvador|Kito|SA|2|
EG|Misr|Qohira|AF|1|x
SV|Salvador|San-Salvador|NA|3|
GQ|Ekvatorial Gvineya|Malabo|AF|3|
ER|Eritreya|Asmera|AF|3|
EE|Estoniya|Tallin|EU|2|
SZ|Esvatini|Mbabane|AF|3|
ET|Efiopiya|Addis-Abeba|AF|2|
FJ|Fiji|Suva|OC|3|
FI|Finlandiya|Xelsinki|EU|1|
FR|Fransiya|Parij|EU|1|
GA|Gabon|Librevil|AF|3|
GM|Gambiya|Banjul|AF|3|
GE|Gruziya|Tbilisi|AS|1|x
DE|Germaniya|Berlin|EU|1|
GH|Gana|Akkra|AF|2|
GR|Gretsiya|Afina|EU|1|
GD|Grenada|Sent-Jorjes|NA|3|
GT|Gvatemala|-|NA|3|
GN|Gvineya|Konakri|AF|3|
GW|Gvineya-Bisau|Bisau|AF|3|
GY|Gayana|Jorjtaun|SA|3|
HT|Gaiti|Port-o-Prens|NA|3|
HN|Gonduras|Tegusigalpa|NA|3|
HU|Vengriya|Budapesht|EU|1|
IS|Islandiya|Reykyavik|EU|2|
IN|Hindiston|Nyu-Dehli|AS|1|
ID|Indoneziya|-|AS|1|x
IR|Eron|Tehron|AS|1|
IQ|Iroq|Bag'dod|AS|1|
IE|Irlandiya|Dublin|EU|2|
IL|Isroil|-|AS|2|
IT|Italiya|Rim|EU|1|
JM|Yamayka|Kingston|NA|2|
JP|Yaponiya|Tokio|AS|1|
JO|Iordaniya|Amman|AS|2|
KZ|Qozog'iston|Astana|AS|1|x
KE|Keniya|Nayrobi|AF|2|
KI|Kiribati|-|OC|3|
KP|Shimoliy Koreya|Pxenyan|AS|2|
KR|Janubiy Koreya|Seul|AS|1|
KW|Quvayt|-|AS|2|
KG|Qirg'iziston|Bishkek|AS|1|
LA|Laos|Vyentyan|AS|3|
LV|Latviya|Riga|EU|2|
LB|Livan|Bayrut|AS|2|
LS|Lesoto|Maseru|AF|3|
LR|Liberiya|Monroviya|AF|3|
LY|Liviya|Tripoli|AF|2|
LI|Lixtenshteyn|Vaduts|EU|3|
LT|Litva|Vilnyus|EU|2|
LU|Lyuksemburg|-|EU|2|
MG|Madagaskar|Antananarivu|AF|2|
MW|Malavi|Lilongve|AF|3|
MY|Malayziya|Kuala-Lumpur|AS|2|
MV|Maldiv orollari|Male|AS|2|
ML|Mali|Bamako|AF|3|
MT|Malta|Valletta|EU|2|
MH|Marshall orollari|Majuro|OC|3|
MR|Mavritaniya|Nuakshot|AF|3|
MU|Mavrikiy|Port-Lui|AF|3|
MX|Meksika|Mexiko|NA|1|
FM|Mikroneziya|Palikir|OC|3|
MD|Moldova|Kishinyov|EU|2|
MC|Monako|-|EU|2|
MN|Mongoliya|Ulan-Bator|AS|2|
ME|Chernogoriya|Podgoritsa|EU|3|
MA|Marokash|Rabot|AF|2|
MZ|Mozambik|Maputu|AF|3|
MM|Myanma|Neypyido|AS|3|
NA|Namibiya|Vindxuk|AF|3|
NR|Nauru|-|OC|3|
NP|Nepal|Katmandu|AS|2|
NL|Niderlandiya|Amsterdam|EU|1|
NZ|Yangi Zelandiya|Vellington|OC|2|
NI|Nikaragua|Managua|NA|3|
NE|Niger|Niamey|AF|3|
NG|Nigeriya|Abuja|AF|2|
MK|Shimoliy Makedoniya|Skopye|EU|3|
NO|Norvegiya|Oslo|EU|1|
OM|Ummon|Masqat|AS|2|
PK|Pokiston|Islomobod|AS|1|
PW|Palau|Ngerulmud|OC|3|
PS|Falastin|-|AS|2|
PA|Panama|-|NA|2|
PG|Papua — Yangi Gvineya|Port-Morsbi|OC|3|
PY|Paragvay|Asunsyon|SA|3|
PE|Peru|Lima|SA|2|
PH|Filippin|Manila|AS|2|
PL|Polsha|Varshava|EU|1|
PT|Portugaliya|Lissabon|EU|1|
QA|Qatar|Doha|AS|2|
RO|Ruminiya|Buxarest|EU|2|
RU|Rossiya|Moskva|EU|1|x
RW|Ruanda|Kigali|AF|3|
KN|Sent-Kits va Nevis|Basstere|NA|3|
LC|Sent-Lyusiya|Kastri|NA|3|
VC|Sent-Vinsent va Grenadinlar|Kingstaun|NA|3|
WS|Samoa|Apia|OC|3|
SM|San-Marino|-|EU|3|
ST|San-Tome va Prinsipi|San-Tome|AF|3|
SA|Saudiya Arabistoni|Ar-Riyod|AS|1|
SN|Senegal|Dakar|AF|2|
RS|Serbiya|Belgrad|EU|2|
SC|Seyshel orollari|Viktoriya|AF|3|
SL|Syerra-Leone|Freetaun|AF|3|
SG|Singapur|-|AS|2|
SK|Slovakiya|Bratislava|EU|2|
SI|Sloveniya|Lyublyana|EU|2|
SB|Solomon orollari|Honiara|OC|3|
SO|Somali|Mogadisho|AF|3|
ZA|Janubiy Afrika Respublikasi|Pretoriya|AF|2|
SS|Janubiy Sudan|Juba|AF|3|
ES|Ispaniya|Madrid|EU|1|
LK|Shri-Lanka|-|AS|2|
SD|Sudan|Xartum|AF|2|
SR|Surinam|Paramaribo|SA|3|
SE|Shvetsiya|Stokgolm|EU|1|
CH|Shveytsariya|Bern|EU|1|
SY|Suriya|Damashq|AS|2|
TJ|Tojikiston|Dushanbe|AS|1|
TZ|Tanzaniya|Dodoma|AF|3|
TH|Tailand|Bangkok|AS|1|
TL|Sharqiy Timor|Dili|AS|3|x
TG|Togo|Lome|AF|3|
TO|Tonga|Nukualofa|OC|3|
TT|Trinidad va Tobago|Port-of-Speyn|NA|3|
TN|Tunis|-|AF|2|
TR|Turkiya|Anqara|AS|1|x
TM|Turkmaniston|Ashxobod|AS|1|
TV|Tuvalu|Funafuti|OC|3|
UG|Uganda|Kampala|AF|3|
UA|Ukraina|Kiyev|EU|1|
AE|Birlashgan Arab Amirliklari|Abu-Dabi|AS|1|
GB|Buyuk Britaniya|London|EU|1|
US|AQSH|Vashington|NA|1|
UY|Urugvay|Montevideo|SA|2|
UZ|O'zbekiston|Toshkent|AS|1|
VU|Vanuatu|Port-Vila|OC|3|
VA|Vatikan|-|EU|2|
VE|Venesuela|Karakas|SA|2|
VN|Vyetnam|Xanoy|AS|1|
YE|Yaman|San'o|AS|2|
ZM|Zambiya|Lusaka|AF|3|
ZW|Zimbabve|Xarare|AF|3|
`;

const flagEmoji = (code: string) => String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

export const COUNTRIES: Country[] = DATA.trim().split('\n').map((line) => {
  const [code, name, capital, continent, tier, marks] = line.split('|');
  return {
    code: code!, name: name!, capital: capital === '-' ? null : capital!, continent: continent as Continent,
    tier: Number(tier) as 1 | 2 | 3, noContinentQuestion: (marks ?? '').includes('x'), emoji: flagEmoji(code!),
  };
});

export const countryByCode = new Map(COUNTRIES.map((c) => [c.code, c]));

/**
 * Bir-biriga o'xshash bayroqlar — bayroq o'yinida chalg'ituvchi variantlar shulardan olinadi.
 * Bitta davlat bir nechta guruhda bo'lishi mumkin.
 */
export const SIMILAR_FLAGS: string[][] = [
  ['ID', 'MC', 'PL', 'SG'],
  ['RO', 'TD', 'AD', 'MD'],
  ['NL', 'LU', 'PY', 'HR', 'FR'],
  ['RU', 'SK', 'SI', 'RS', 'NL'],
  ['IE', 'CI', 'IT', 'MX'],
  ['IN', 'NE', 'IE', 'CI'],
  ['AU', 'NZ', 'FJ', 'TV', 'GB'],
  ['NO', 'IS', 'DK', 'SE', 'FI'],
  ['CO', 'EC', 'VE'],
  ['SV', 'NI', 'HN', 'GT', 'AR', 'UY'],
  ['ML', 'GN', 'SN', 'CM'],
  ['GH', 'BO', 'LT', 'ET'],
  ['YE', 'EG', 'SY', 'IQ', 'SD'],
  ['JO', 'PS', 'SD', 'AE', 'KW'],
  ['AT', 'LV', 'PE', 'CA', 'LB'],
  ['HU', 'BG', 'TJ', 'IR', 'IT'],
  ['DE', 'BE', 'LT'],
  ['US', 'LR', 'MY', 'TG'],
  ['CN', 'VN', 'KG'],
  ['TR', 'TN', 'DZ', 'AZ', 'PK', 'UZ', 'MV', 'MR'],
  ['KZ', 'PW', 'RW', 'KG', 'MK'],
  ['JP', 'BD', 'PW', 'KR', 'LA'],
  ['GR', 'UY', 'IL', 'FI'],
  ['CU', 'PH', 'CZ', 'TL', 'BS', 'SD', 'JO', 'PS'],
  ['TH', 'CR', 'KP'],
  ['ZA', 'GY', 'VU', 'ER'],
  ['KE', 'SS', 'MW'],
  ['TZ', 'NA', 'CG', 'CD', 'TT', 'SC', 'BN'],
  ['CH', 'DK', 'GE', 'TO', 'MT'],
  ['SA', 'PK', 'LY', 'MR', 'DZ'],
  ['BR', 'JM', 'GA', 'LT'],
  ['EE', 'BW', 'SO', 'FM', 'HN'],
  ['QA', 'BH'],
  ['ES', 'MK', 'KG', 'CO'],
  ['BF', 'GW', 'BJ', 'GH', 'TG'],
  ['ZM', 'ZW', 'AO', 'MZ'],
];
