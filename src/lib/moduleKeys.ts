// Phím tắt chuyển mục: giữ ⌘ + ⌥ (Windows: Ctrl + Alt) hiện bảng, bấm phím để tới mục
// (components/shortcuts/ModuleKeys.tsx). Cùng cách dùng với tony-study.

/**
 * Phím theo thứ tự menu bên trái: 1…9, 0, rồi tới chữ.
 * Chữ chọn né phím trình duyệt / macOS giữ riêng với ⌘⌥ (Q thoát, W đóng tab, D Dock, I/J/U công cụ lập trình…).
 */
export const MODULE_KEY_CAPS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'S', 'G', 'K', 'X', 'Z'] as const;
/** Cài đặt luôn ở phím dấu trừ, không phụ thuộc số mục trong menu. */
export const SETTINGS_KEY_CAP = '-';
export const LOCK_KEY_CAP = 'L';

/** Đọc `code` chứ không đọc `key`: giữ ⌥ thì `key` thành ký tự lạ (¡, ™…). */
export function keyCapOf(code: string): string | null {
  if (code === 'Minus' || code === 'NumpadSubtract') return SETTINGS_KEY_CAP;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
  if (digit) return digit[1];
  const letter = /^Key([A-Z])$/.exec(code);
  return letter ? letter[1] : null;
}

interface Mods { metaKey: boolean; altKey: boolean; ctrlKey: boolean; shiftKey: boolean }

/** Đang giữ đúng tổ hợp: Mac = ⌘ + ⌥, máy khác = Ctrl + Alt (không kèm phím giữ nào khác). */
export const holdsModuleKeys = (e: Mods, mac: boolean) =>
  e.altKey && !e.shiftKey && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform);
