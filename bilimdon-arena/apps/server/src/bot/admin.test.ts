import { describe, expect, it } from 'vitest';

process.env.DATABASE_URL = 'pglite://memory';

describe('kanal havolasini tanish', () => {
  it('accepts @username, t.me links, post links and -100 ids', async () => {
    const { parseChannelRef } = await import('./admin');
    expect(parseChannelRef('@bilimdon_news')).toBe('@bilimdon_news');
    expect(parseChannelRef('bilimdon_news')).toBe('@bilimdon_news');
    expect(parseChannelRef('https://t.me/bilimdon_news')).toBe('@bilimdon_news');
    expect(parseChannelRef('t.me/bilimdon_news/123')).toBe('@bilimdon_news');
    expect(parseChannelRef('https://t.me/c/1234567890/55')).toBe(-1001234567890);
    expect(parseChannelRef('-1001234567890')).toBe(-1001234567890);
    expect(parseChannelRef('salom dunyo')).toBeNull();
    expect(parseChannelRef('https://t.me/+AbCdEf')).toBeNull();
  });
});
