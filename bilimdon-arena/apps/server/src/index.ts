import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { webhookCallback } from 'grammy';
import { env } from './config/env';
import { runMigrations } from './db/migrate';
import { seedIfEmpty } from './db/seed';
import { registerRoutes } from './api/routes';
import { registerWs } from './realtime/ws';
import { rooms } from './realtime/rooms';
import { cancelStaleSessions } from './modules/sessions';
import { finishEnded } from './modules/tournaments';
import { tgApi } from './modules/telegramApi';
import { createBot, setBotCommands } from './bot/bot';
import { notifyMatchStarted } from './modules/invites';

async function main() {
  await runMigrations();
  await seedIfEmpty();

  const app = Fastify({ logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' }, trustProxy: true });
  await app.register(cors, { origin: env.corsOrigins, credentials: false });
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });
  app.setErrorHandler((err: Error & { statusCode?: number; issues?: unknown }, _req, reply) => {
    const code = err.statusCode ?? (err.name === 'ZodError' ? 400 : 500);
    if (code >= 500) app.log.error(err);
    reply.status(code).send({ error: code >= 500 ? 'Ichki server xatosi' : err.message });
  });

  await registerRoutes(app);
  await registerWs(app);

  // ───────── Bot ─────────
  if (env.BOT_TOKEN) {
    const bot = createBot();
    if (env.BOT_MODE === 'webhook') {
      app.post('/telegram/webhook', webhookCallback(bot, 'fastify', { secretToken: env.WEBHOOK_SECRET }));
      await bot.api.setWebhook(`${env.PUBLIC_API_URL}/telegram/webhook`, {
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ['message', 'callback_query', 'pre_checkout_query', 'my_chat_member'],
      });
    } else {
      await bot.api.deleteWebhook();
      // Deploy paytida eski nusxa hali ishlayotgan bo'lsa Telegram 409 qaytaradi — yiqilmasdan kutib qayta ulanamiz
      const startPolling = (): void => {
        bot.start({ allowed_updates: ['message', 'callback_query', 'pre_checkout_query', 'my_chat_member'], onStart: (me) => app.log.info(`🤖 @${me.username} polling rejimida`) })
          .catch((e: { error_code?: number }) => {
            if (e?.error_code !== 409) app.log.error(e, 'bot polling');
            else app.log.warn('Boshqa bot nusxasi hali ishlayapti (409) — 5 soniyadan keyin qayta ulanamiz');
            setTimeout(startPolling, 5000);
          });
      };
      startPolling();
    }
    await setBotCommands(bot).catch((e) => app.log.warn(e, 'setMyCommands'));
    rooms.onMatchStarted = (info) => notifyMatchStarted(bot.api, info);
  } else {
    app.log.warn('BOT_TOKEN yo\'q — bot o\'chirilgan, faqat API/WS ishlaydi (dev)');
  }

  setInterval(() => void rooms.tick().catch((e) => app.log.error(e)), 1000).unref();
  setInterval(() => void cancelStaleSessions().catch(() => {}), 5 * 60_000).unref();
  setInterval(() => void finishEnded(env.BOT_TOKEN ? tgApi : undefined).catch((e) => app.log.error(e, 'turnirlar')), 60_000).unref();

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
