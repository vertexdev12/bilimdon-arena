import type { FastifyRequest } from 'fastify';
import { env, isAdmin } from '../config/env';
import { verifyInitData, InitDataError, type VerifiedInitData } from '../auth/initData';
import { upsertUser } from '../modules/users';
import { parseStartParam } from '@bilimdon/shared';
import { canBeReferred, registerReferral } from '../modules/referral';

export interface AuthContext {
  user: NonNullable<Awaited<ReturnType<typeof upsertUser>>['user']>;
  init: VerifiedInitData;
  created: boolean;
}

/**
 * initData -> foydalanuvchi. ALLOW_DEV_AUTH=true bo'lsa (faqat lokal!) "dev:<id>:<ism>" qabul qilinadi.
 * Birinchi kirishda start_param=r_<id> bo'lsa referal ro'yxatga olinadi.
 */
export async function authenticate(raw: string): Promise<AuthContext> {
  let init: VerifiedInitData;
  if (env.ALLOW_DEV_AUTH && raw.startsWith('dev:')) {
    const [, id, name] = raw.split(':');
    init = { user: { id: Number(id), first_name: name || 'Dev' }, authDate: Date.now() / 1000, startParam: null, chatInstance: null, chatType: null, queryId: null };
  } else {
    init = verifyInitData(raw, env.BOT_TOKEN, env.INIT_DATA_MAX_AGE);
  }
  const { user, created } = await upsertUser(init.user, { fresh: true });
  // referal: do'st hali o'ynamagan bo'lsa (bot bor guruhda yozgan yoki botni avval ochgan bo'lsa ham)
  const sp = parseStartParam(init.startParam);
  if (sp.kind === 'referral' && canBeReferred(user)) {
    const r = await registerReferral(sp.referrerId, user.id);
    if (r.ok) user.referredBy = sp.referrerId;
  }
  return { user, init, created };
}

/** Har foydalanuvchiga: 10 soniyada ko'pi bilan 80 so'rov (bot/skript bilan bombardimon qilishga qarshi) */
const hits = new Map<number, { n: number; at: number }>();
function rateLimit(userId: number) {
  const now = Date.now();
  const h = hits.get(userId);
  if (!h || now - h.at > 10_000) {
    if (hits.size > 50_000) hits.clear();
    hits.set(userId, { n: 1, at: now });
    return;
  }
  if (++h.n > 80) throw Object.assign(new Error("Juda ko'p so'rov. Biroz kuting."), { statusCode: 429 });
}

export async function requireAuth(req: FastifyRequest): Promise<AuthContext> {
  const h = req.headers.authorization ?? '';
  const raw = h.startsWith('tma ') ? h.slice(4) : '';
  let ctx: AuthContext;
  try {
    ctx = await authenticate(raw);
  } catch (e) {
    const err = new Error(e instanceof InitDataError ? e.message : 'Avtorizatsiya xatosi') as Error & { statusCode: number };
    err.statusCode = 401;
    throw err;
  }
  rateLimit(ctx.user.id);
  if (ctx.user.isBanned && !isAdmin(ctx.user.id)) throw Object.assign(new Error('🚫 Hisobingiz bloklangan'), { statusCode: 403 });
  return ctx;
}
