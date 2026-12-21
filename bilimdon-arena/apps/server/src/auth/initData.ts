import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TgWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
}

export interface VerifiedInitData {
  user: TgWebAppUser;
  authDate: number;
  startParam: string | null;
  chatInstance: string | null;
  chatType: string | null;
  queryId: string | null;
}

export class InitDataError extends Error {}

/**
 * Telegram Mini App initData imzosini tekshirish (HMAC-SHA256).
 *   secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
 *   hash       = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
 * data_check_string — `hash`dan boshqa barcha maydonlar, kalit bo'yicha saralangan, "\n" bilan.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyInitData(raw: string, botToken: string, maxAgeSec = 86400, now = Date.now()): VerifiedInitData {
  if (!raw) throw new InitDataError('initData yo\'q');
  if (!botToken) throw new InitDataError('BOT_TOKEN sozlanmagan');
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new InitDataError('hash noto\'g\'ri');
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(dataCheckString).digest();
  const given = Buffer.from(hash, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new InitDataError('Imzo mos kelmadi');
  }

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate)) throw new InitDataError('auth_date yo\'q');
  if (maxAgeSec > 0 && now / 1000 - authDate > maxAgeSec) throw new InitDataError('initData eskirgan');

  const userRaw = params.get('user');
  if (!userRaw) throw new InitDataError('user yo\'q');
  const user = JSON.parse(userRaw) as TgWebAppUser;
  if (!Number.isSafeInteger(user.id)) throw new InitDataError('user.id noto\'g\'ri');

  return {
    user,
    authDate,
    startParam: params.get('start_param'),
    chatInstance: params.get('chat_instance'),
    chatType: params.get('chat_type'),
    queryId: params.get('query_id'),
  };
}

/** Testlar va lokal ishlab chiqish uchun: haqiqiy imzolangan initData yasaydi. */
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  const dcs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', createHmac('sha256', secret).update(dcs).digest('hex'));
  return params.toString();
}
