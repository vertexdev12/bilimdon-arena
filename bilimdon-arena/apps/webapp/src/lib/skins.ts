import { useSyncExternalStore } from 'react';
import { skinById } from '@bilimdon/shared';

/** Foydalanuvchi taqqan o'yin dizaynlari (do'kondan). App `me` kelganda yangilaydi. */
let skins: Record<string, string> = {};
const subs = new Set<() => void>();
export function setSkins(next: Record<string, string> | undefined) {
  skins = next ?? {};
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** O'yin uchun taqilgan skin ranglari: [och, to'q] yoki null */
export function useSkin(gameSlug: string): [string, string] | null {
  const id = useSyncExternalStore(subscribe, () => skins[gameSlug]);
  return skinById(id)?.colors ?? null;
}

/** Taxta kataklari uchun CSS o'zgaruvchilari */
export const boardVars = (c: [string, string] | null) => (c ? ({ ['--sq-l' as string]: c[0], ['--sq-d' as string]: c[1] }) : undefined);
