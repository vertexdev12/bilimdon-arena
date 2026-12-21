/** Telegram WebApp SDK uchun yupqa o'ram. Telegram tashqarisida (brauzerda) xavfsiz no-op. */
type Haptic = 'light' | 'medium' | 'heavy';
interface TgWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name: string; photo_url?: string }; start_param?: string };
  colorScheme: 'light' | 'dark';
  themeParams: Record<string, string>;
  ready(): void;
  expand(): void;
  openTelegramLink(url: string): void;
  openInvoice(url: string, cb?: (status: string) => void): void;
  showAlert(msg: string): void;
  HapticFeedback: { impactOccurred(s: Haptic): void; notificationOccurred(t: 'success' | 'error' | 'warning'): void; selectionChanged(): void };
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  onEvent(e: string, cb: () => void): void;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
}

declare global { interface Window { Telegram?: { WebApp: TgWebApp } } }

export const tg: TgWebApp | null = window.Telegram?.WebApp?.initData ? window.Telegram.WebApp : null;
export const isTelegram = !!tg;
export const initData = tg?.initData ?? '';

/** start_param: Telegram'dan yoki brauzerda sinash uchun ?startapp= dan */
export const startParam: string | null =
  tg?.initDataUnsafe.start_param ?? new URLSearchParams(location.search).get('startapp');

export function setupTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  const apply = () => document.documentElement.dataset.theme = tg.colorScheme;
  apply();
  tg.onEvent('themeChanged', apply);
  tg.setHeaderColor?.(tg.colorScheme === 'dark' ? '#10204A' : '#F3F6FB');
  tg.setBackgroundColor?.(tg.colorScheme === 'dark' ? '#10204A' : '#F3F6FB');
}

export const haptic = {
  tap: () => tg?.HapticFeedback.impactOccurred('light'),
  select: () => tg?.HapticFeedback.selectionChanged(),
  success: () => tg?.HapticFeedback.notificationOccurred('success'),
  error: () => tg?.HapticFeedback.notificationOccurred('error'),
};

export function openLink(url: string) {
  if (tg) tg.openTelegramLink(url);
  else window.open(url, '_blank');
}
