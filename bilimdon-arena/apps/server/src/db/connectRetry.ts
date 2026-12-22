import net from 'node:net';

/**
 * Railway bepul tarifida Postgres ishlatilmasa uxlab qoladi. Uyg'onayotganda
 * birinchi ulanishlar ECONNREFUSED bilan qaytadi. Shu xatolarda bir necha
 * soniya kutib qayta urinamiz, shunda so'rov xato bermay, baza uyg'onishini kutadi.
 */
const RETRYABLE = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN', 'ENOTFOUND']);

export interface RetryOptions {
  /** Jami kutish chegarasi, ms. */
  maxWaitMs?: number;
  /** Birinchi kutish, ms (har safar 2 baravar oshadi, 2 s dan oshmaydi). */
  initialDelayMs?: number;
  onRetry?: (attempt: number, code: string, delayMs: number) => void;
}

function connectOnce(host: string, port: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const onError = (err: Error) => {
      socket.destroy();
      reject(err);
    };
    socket.once('error', onError);
    socket.once('connect', () => {
      socket.removeListener('error', onError);
      resolve(socket);
    });
  });
}

export async function connectWithRetry(host: string, port: number, opts: RetryOptions = {}): Promise<net.Socket> {
  const maxWaitMs = opts.maxWaitMs ?? 60_000;
  let delay = opts.initialDelayMs ?? 250;
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      return await connectOnce(host, port);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      if (!RETRYABLE.has(code) || Date.now() - started + delay > maxWaitMs) throw err;
      opts.onRetry?.(attempt, code, delay);
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 2_000);
    }
  }
}
