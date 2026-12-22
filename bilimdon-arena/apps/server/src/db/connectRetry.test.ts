import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { connectWithRetry } from './connectRetry';

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

describe('connectWithRetry', () => {
  it('waits until a sleeping server starts listening', async () => {
    const port = await freePort();
    let server: net.Server | undefined;
    setTimeout(() => { server = net.createServer((c) => c.end()).listen(port, '127.0.0.1'); }, 700);
    const retries: string[] = [];
    const socket = await connectWithRetry('127.0.0.1', port, { initialDelayMs: 100, onRetry: (_n, code) => retries.push(code) });
    expect(retries.length).toBeGreaterThan(0);
    expect(retries.every((c) => c === 'ECONNREFUSED')).toBe(true);
    socket.destroy();
    server?.close();
  });

  it('gives up after maxWaitMs', async () => {
    const port = await freePort();
    await expect(connectWithRetry('127.0.0.1', port, { initialDelayMs: 50, maxWaitMs: 300 })).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  });
});
