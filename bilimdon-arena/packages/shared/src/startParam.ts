/**
 * Mini App start_param formati (Telegram: faqat [A-Za-z0-9_-], <= 512 belgi).
 *   s_<sessionId>   — guruh sessiyasiga ulanish
 *   r_<telegramId>  — referal havola
 *   q_<quizCode>    — UGC (shaxsiy) test
 *   d               — kunlik so'z
 *   g_<slug>        — o'yinni to'g'ridan-to'g'ri ochish (masalan g_bolta)
 */
export type StartParam =
  | { kind: 'session'; sessionId: string }
  | { kind: 'referral'; referrerId: number }
  | { kind: 'quiz'; code: string }
  | { kind: 'daily' }
  | { kind: 'game'; slug: string }
  | { kind: 'tournament'; id: number }
  | { kind: 'none' };

const SAFE = /^[A-Za-z0-9_-]{1,64}$/;

export function encodeStartParam(p: StartParam): string {
  switch (p.kind) {
    case 'session':
      return `s_${p.sessionId}`;
    case 'referral':
      return `r_${p.referrerId}`;
    case 'quiz':
      return `q_${p.code}`;
    case 'daily':
      return 'd';
    case 'game':
      return `g_${p.slug}`;
    case 'tournament':
      return `t_${p.id}`;
    default:
      return '';
  }
}

export function parseStartParam(raw: string | null | undefined): StartParam {
  if (!raw || raw.length > 512) return { kind: 'none' };
  if (raw === 'd') return { kind: 'daily' };
  const [prefix, ...rest] = raw.split('_');
  const value = rest.join('_');
  if (!SAFE.test(value)) return { kind: 'none' };
  if (prefix === 's') return { kind: 'session', sessionId: value };
  if (prefix === 'q') return { kind: 'quiz', code: value };
  if (prefix === 'g' && /^[a-z0-9_]{1,32}$/.test(value)) return { kind: 'game', slug: value };
  if (prefix === 'r' && /^\d{1,15}$/.test(value)) return { kind: 'referral', referrerId: Number(value) };
  if (prefix === 't' && /^\d{1,9}$/.test(value)) return { kind: 'tournament', id: Number(value) };
  return { kind: 'none' };
}

/**
 * Shaxsiy chatdagi web_app tugmasi uchun URL: Mini App to'g'ridan-to'g'ri shu sessiya/o'yin bilan ochiladi
 * (web_app tugmasida start_param bo'lmaydi — klient ?startapp= ni o'qiydi).
 */
export function webAppUrl(base: string, p: StartParam): string {
  const sp = encodeStartParam(p);
  return sp ? `${base}${base.includes('?') ? '&' : '?'}startapp=${sp}` : base;
}

export function miniAppLink(botUsername: string, appShortName: string, p: StartParam): string {
  const sp = encodeStartParam(p);
  const base = `https://t.me/${botUsername}/${appShortName}`;
  return sp ? `${base}?startapp=${sp}` : base;
}
