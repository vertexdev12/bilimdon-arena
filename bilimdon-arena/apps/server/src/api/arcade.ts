import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BOLTA } from '@bilimdon/shared';
import { requireAuth } from './auth';
import { ArcadeError, finishBoltaRun, startBoltaRun } from '../modules/arcade';
import { top } from '../modules/leaderboard';

export async function registerArcadeRoutes(app: FastifyInstance) {
  app.post('/api/arcade/bolta/start', async (req) => {
    const { user } = await requireAuth(req);
    return startBoltaRun(user.id);
  });

  app.post('/api/arcade/bolta/finish', { bodyLimit: 256 * 1024 }, async (req) => {
    const { user } = await requireAuth(req);
    const b = z.object({
      runId: z.string().min(8).max(32),
      taps: z.array(z.tuple([z.number().int().min(0).max(3_600_000), z.union([z.literal(0), z.literal(1)])])).max(BOLTA.maxTaps),
    }).parse(req.body);
    try {
      return await finishBoltaRun(user.id, b.runId, b.taps);
    } catch (e) {
      if (e instanceof ArcadeError) throw Object.assign(e, { statusCode: 400 });
      throw e;
    }
  });

  app.get('/api/arcade/bolta/top', async (req) => {
    await requireAuth(req);
    return { rows: await top({ scope: 'game_best', gameSlug: 'bolta', limit: 20 }) };
  });
}
