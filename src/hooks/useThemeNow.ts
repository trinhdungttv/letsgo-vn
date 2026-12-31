import { useSyncExternalStore } from 'react';
import { subscribeTheme, themeSnapshot, type ThemeNow } from '../lib/theme';

/** Chủ đề đang hiện + cài đặt tự đổi ngày / đêm. */
export function useThemeNow(): ThemeNow {
  return useSyncExternalStore(subscribeTheme, themeSnapshot);
}
