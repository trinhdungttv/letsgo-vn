// Khóa màn hình bằng tay (⌘ + ⌥ + L). Ghi token phiên đang khóa vào localStorage: F5 hay mở tab mới vẫn khóa,
// đăng nhập lại (token mới) thì tự hết khóa. Đây là lớp che màn hình — chốt dữ liệu vẫn là phiên đăng nhập ở server.
import { useSyncExternalStore } from 'react';
import { getStoredSessionToken } from './sessionToken';

const KEY = 'lgvn_screen_lock';
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

const isLocked = () => {
  try {
    const token = getStoredSessionToken();
    return !!token && localStorage.getItem(KEY) === token;
  } catch {
    return false;
  }
};

export function lockScreen() {
  const token = getStoredSessionToken();
  if (!token) return;
  try { localStorage.setItem(KEY, token); } catch { return; }
  emit();
}

export function unlockScreen() {
  try { localStorage.removeItem(KEY); } catch { /* chế độ riêng tư */ }
  emit();
}

function subscribe(cb: () => void) {
  subs.add(cb);
  // Tab khác khóa / mở khóa → tab này theo
  window.addEventListener('storage', cb);
  return () => {
    subs.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

export const useScreenLocked = () => useSyncExternalStore(subscribe, isLocked, () => false);
