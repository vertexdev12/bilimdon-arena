import { z } from 'zod';

const csv = (s: string | undefined) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(8080),
  BOT_TOKEN: z.string().default(''),
  BOT_USERNAME: z.string().default('BilimdonArenaBot'),
  MINIAPP_SHORT_NAME: z.string().default('play'),
  WEBAPP_URL: z.string().default('http://localhost:5173'),
  BOT_MODE: z.enum(['polling', 'webhook']).default('polling'),
  PUBLIC_API_URL: z.string().default(''),
  WEBHOOK_SECRET: z.string().default(''),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  ADMIN_IDS: z.string().default(''),
  INIT_DATA_MAX_AGE: z.coerce.number().default(86400),
  ALLOW_DEV_AUTH: z.string().default('false').transform((v) => v === 'true'),
  DATABASE_URL: z.string().default('pglite://./.pglite'),
});

const parsed = schema.parse(process.env);

if (parsed.NODE_ENV === 'production') {
  if (!parsed.BOT_TOKEN) throw new Error('BOT_TOKEN production rejimida majburiy');
  if (parsed.ALLOW_DEV_AUTH) throw new Error('ALLOW_DEV_AUTH production rejimida yoqilmasligi kerak');
  if (parsed.BOT_MODE === 'webhook' && (!parsed.PUBLIC_API_URL || !parsed.WEBHOOK_SECRET)) {
    throw new Error('Webhook rejimida PUBLIC_API_URL va WEBHOOK_SECRET majburiy');
  }
}

export const env = {
  ...parsed,
  corsOrigins: csv(parsed.CORS_ORIGINS),
  adminIds: new Set(csv(parsed.ADMIN_IDS).map(Number)),
};
export const isAdmin = (userId: number) => env.adminIds.has(userId);
