import { getGame } from '@bilimdon/shared';

/** Registry'dagi nom va emoji */
export const meta = (slug: string) => {
  const g = getGame(slug);
  return { slug, title: g?.title ?? slug, emoji: g?.emoji ?? '🎮' };
};

/** Har chat uchun yaqinda tushgan elementlar — keyingi o'yinda takrorlanmasin */
export class RecentMemory {
  private map = new Map<number, string[]>();
  constructor(private readonly size: number) {}
  get(chatId: number): ReadonlySet<string> { return new Set(this.map.get(chatId) ?? []); }
  add(chatId: number, ids: string[]) {
    const list = [...(this.map.get(chatId) ?? []), ...ids];
    this.map.set(chatId, list.slice(-this.size));
  }
}
