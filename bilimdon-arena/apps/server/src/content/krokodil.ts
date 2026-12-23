/**
 * "So'z top" o'yini uchun so'zlar: boshlovchi so'zni ko'radi va uni aytmasdan tushuntiradi.
 * Tushuntirish oson bo'lgan, hammaga tanish so'zlar. Admin paneldan qo'shilganlari bazadan qo'shiladi.
 */
const DATA = `
Uy: uy xona oshxona hammom hovli eshik deraza tom devor pol shift zina yerto'la ayvon darvoza panjara parda gilam stol stul kursi divan karavot shkaf javon tokcha oyna ko'zgu soat chiroq lampa yostiq ko'rpa choyshab ko'rpacha sandal pech mo'ri televizor muzlatgich konditsioner changyutgich dazmol kir_yuvish_mashinasi supurgi chelak tog'ora sovun shampun sochiq tish_cho'tkasi taroq qaychi igna ip tugma qulf kalit qo'ng'iroq
Oshxona: qozon choynak piyola kosa likopcha laganda qoshiq sanchqi pichoq cho'mich kapgir tova shisha banka idish termos samovar tandir o'choq gaz_plita mikroto'lqinli_pech blender mikser elak taxta jo'mrak lagan dasturxon
Taom: palov somsa manti lag'mon sho'rva shashlik non chuchvara norin halim sumalak qatlama chak-chak murabbo qatiq qaymoq sut pishloq tvorog yog' asal shakar tuz murch guruch un makaron tuxum go'sht kolbasa sosiska kotlet pitsa burger salat shirinlik tort pirojniy muzqaymoq konfet shokolad pechenye kompot sharbat choy qahva limonad ayron kefir mastava dimlama qovurma moshxo'rda shovla beshbarmoq tandir_go'sht kabob jiz
Meva: olma nok uzum anor anjir behi o'rik shaftoli olcha gilos qovun tarvuz xurmo limon banan apelsin mandarin yong'oq bodom pista qulupnay malina jiyda olxo'ri ananas kivi mango greypfrut tut zarang kokos avokado yeryong'oq mayiz
Sabzavot: sabzi piyoz karam bodring pomidor kartoshka sholg'om lavlagi turp qalampir baqlajon qovoq sarimsoq ismaloq rediska no'xat loviya mosh makkajo'xori ko'kat shivit kashnich rayhon jambil qo'ziqorin
Hayvon: ot sigir buqa buzoq qo'y qo'zi echki uloqcha tuya eshak it kuchuk mushuk mushukcha sher yo'lbars bo'ri tulki ayiq quyon kiyik fil jirafa maymun zebra olmaxon kirpi toshbaqa timsoh ilon kenguru sichqon kalamush cho'chqa begemot karkidon leopard gepard yenot panda koala ko'rshapalak qunduz sug'ur jayra arslon
Qush: burgut lochin qarg'a chumchuq laylak kaptar to'ti bulbul qaldirg'och tovus tovuq xo'roz jo'ja o'rdak g'oz kurka kakku boyqush qirg'iy pingvin tuyaqush flamingo oqqush hakka qizilishton bedana kaklik
Hasharot va suv: ari chivin pashsha kapalak qo'ng'iz chumoli o'rgimchak chigirtka ninachi xonqizi qurt chuvalchang baliq akula delfin kit qisqichbaqa krab meduza ilonbaliq osminog qurbaqa
Kasb: shifokor o'qituvchi haydovchi oshpaz duradgor dehqon muhandis uchuvchi sartarosh sotuvchi rassom shoir quruvchi hamshira dasturchi jurnalist militsioner o't_o'chiruvchi askar sudya advokat bankir kosmonavt aktyor qo'shiqchi raqqosa sportchi murabbiy farmatsevt stomatolog veterinar bog'bon cho'pon novvoy qassob tikuvchi poyabzalchi zargar temirchi kulol fotograf rejissyor tarjimon kutubxonachi pochtachi kassir ofitsiant farrosh qorovul elektrik santexnik mexanik arxitektor olim ixtirochi yozuvchi muallim tarbiyachi direktor prezident
Tana: bosh qo'l oyoq ko'z quloq burun og'iz lab til tish soch barmoq yelka tizza tirsak qosh kiprik yuz peshona yonoq iyak bo'yin qorin bel tovon tirnoq yurak o'pka jigar oshqozon suyak qon teri mushak miya
Kiyim: do'ppi chopon ko'ylak shim kurtka palto etik tufli shapka qalpoq ro'mol paypoq qo'lqop belbog' kamar galstuk kostyum yubka futbolka sviter krossovka shippak xalat pijama sharf ko'zoynak uzuk sirg'a bilaguzuk marjon soat hamyon sumka ryukzak soyabon atlas adras
Tabiat: quyosh oy yulduz bulut yomg'ir shamol daryo dengiz ko'l tog' o'rmon cho'l vodiy sharshara kamalak chaqmoq momaqaldiroq qor muz shabnam tuman do'l bo'ron qum tosh tuproq g'or orol qirg'oq to'lqin buloq quduq ariq vulqon zilzila sayyora kometa osmon ufq tong shom kun tun bahor yoz kuz qish gul daraxt barg ildiz shox urug' maysa o't chinor tol terak archa qayin lola atirgul romashka moychechak kaktus palma bambuk
Shahar: ko'cha yo'l ko'prik bino osmono'par do'kon bozor maktab universitet kasalxona dorixona bank pochta muzey teatr kino sirk hayvonot_bog'i bog' park favvora maydon bekat aeroport vokzal port masjid kutubxona stadion restoran kafe mehmonxona sartaroshxona choyxona zavod fabrika ferma ombor svetofor yo'lak trotuar avtoturargoh benzinkolonka
Transport: mashina avtobus poyezd samolyot velosiped kema qayiq tramvay trolleybus metro vertolyot mototsikl taksi raketa yuk_mashinasi traktor ekskavator kran tez_yordam o't_o'chirish_mashinasi samokat skeytbord arava chana parashyut havo_shari suv_osti_kemasi yaxta g'ildirak rul dvigatel benzin
Maktab: kitob daftar ruchka qalam sinf parta doska bo'r lug'at imtihon dars o'quvchi sumka chizg'ich o'chirg'ich sirkul globus xarita kundalik baho tanaffus qo'ng'iroq uyga_vazifa diktant insho matematika fizika kimyo biologiya tarix geografiya alifbo harf raqam kalkulyator
Sport: futbol shaxmat shashka kurash boks tennis basketbol voleybol suzish yugurish gimnastika chempion stadion medal hakam darvozabon gol to'p raketka setka shtanga gantel trenajor olimpiada kubok musobaqa marafon sakrash velosport chang'i konki xokkey regbi golf kamon nayza qilich karate dzyudo sumo
Texnologiya: kompyuter telefon internet klaviatura monitor printer dastur sichqoncha kamera robot planshet noutbuk quloqchin zaryadlovchi batareya fleshka kabel modem sun'iy_yo'ldosh antenna radio mikrofon karnay proyektor skaner dron o'yin_pristavkasi smart_soat elektron_pochta parol veb-sayt ilova xabar selfi video
Musiqa va san'at: dutor rubob tanbur doira nay karnay surnay g'ijjak chang pianino gitara skripka baraban garmon akkordeon saksofon truba qo'shiq raqs kuy she'r ertak doston roman hikoya rasm haykal bo'yoq mo'yqalam molbert sahna parda tomosha kontsert festival
Bayram va an'ana: to'y bayram navro'z hayit sumalak beshik sovg'a tabrik tilak mehmon dasturxon kelin kuyov sep sovchi xina qarsak gulchambar mash'al feyerverk shar archa qorbobo qorqiz tug'ilgan_kun sham
Inson va oila: ona ota bobo buvi aka uka opa singil xola amma tog'a amaki jiyan nevara chaqaloq bola qiz o'g'il yigit kelin kuyov qo'shni do'st mehmon egizak
Tushuncha: do'stlik bilim vatan oila mehnat baxt sabr g'alaba mustaqillik orzu tinchlik mehr hurmat odob sadoqat sevgi qo'rquv kulgi yig'i uyqu tush xotira vaqt sir omad hazil hasad g'urur uyat shodlik qayg'u jasorat dangasalik halollik saxiylik ochko'zlik tejamkorlik
Narsalar: pul tanga hamyon xat konvert marka kalit qulf zanjir arqon sim mix bolg'a arra randa otvyortka ombir belkurak ketmon o'roq bolta tesha narvon chelak shisha quti xalta savat sandiq muhr ko'rsatkich chiroqcha gugurt zajigalka sham fonar kompas durbin teleskop mikroskop lupa tarozi o'lchov_lentasi termometr budilnik qum_soat oyna shisha o'yinchoq qo'g'irchoq ayiqcha koptok varrak bayroq toj qilich qalqon kamon nayza miltiq to'pponcha
Ertak va qahramon: dev pari ajdar alp bahodir sehrgar jodugar malika shahzoda podsho vazir qaroqchi qaroqchilar_kemasi xazina sehrli_gilam sehrli_chiroq jin uchar_gilam ko'zgu Alpomish Go'ro'g'li Nasriddin_Afandi
Shahar nomi: Toshkent Samarqand Buxoro Xiva Namangan Andijon Farg'ona Qarshi Termiz Nukus Urganch Jizzax Guliston Navoiy Qo'qon Marg'ilon Shahrisabz Chirchiq Angren Olmaliq
Davlat: Rossiya Xitoy Yaponiya Amerika Germaniya Fransiya Italiya Ispaniya Turkiya Misr Hindiston Braziliya Kanada Avstraliya Angliya Qozog'iston Qirg'iziston Tojikiston Turkmaniston Afg'oniston Eron Koreya Arabiston
Harakat: yugurish sakrash suzish uchish raqs qo'shiq_kuylash uxlash esnash aksirish yo'tal kulish yig'lash hushtak_chalish qarsak_chalish quchoqlash salomlashish xayrlashish o'qish yozish chizish pishirish yuvish supurish tikish to'qish ekish o'rish terish qazish ko'tarish itarish tortish otish ushlash tepish urish tishlash chaynash yutish ichish hidlash tinglash qarash yashirinish izlash
Joy va bino: qal'a saroy minora gumbaz madrasa maqbara karvonsaroy hammom ko'shk chayla o'tov chodir kulba yotoqxona sinfxona laboratoriya ustaxona garaj omborxona otxona molxona tovuqxona bolalar_bog'chasi o'yin_maydonchasi suzish_havzasi aquapark attraksion charxpalak karusel
Kasallik va salomatlik: shamollash isitma bosh_og'rig'i tish_og'rig'i yo'tal tumov dori tabletka ukol bint plastir termometr shifoxona vitamin
Fasl va vaqt: soniya daqiqa soat hafta oy yil asr dushanba seshanba chorshanba payshanba juma shanba yakshanba ertalab tushlik kechqurun yarim_tun kalendar
`;

export interface KrokodilWord { word: string; topic: string }

/** Ko'p so'zli iboralar ham bor ("o't_o'chiruvchi") — ular "_" bilan emas, oddiy probel bilan yozilgan. */
export const KROKODIL_WORDS: KrokodilWord[] = (() => {
  const seen = new Set<string>();
  const out: KrokodilWord[] = [];
  for (const line of DATA.trim().split('\n')) {
    const i = line.indexOf(':');
    const topic = line.slice(0, i).trim();
    for (const raw of line.slice(i + 1).trim().split(/\s+/)) {
      const word = raw.replaceAll('_', ' ');
      const key = word.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ word, topic });
    }
  }
  return out;
})();
