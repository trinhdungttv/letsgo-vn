import { useEffect, useRef } from 'react';
import { SESSION_RENEWED_EVENT } from '../lib/session/relogin';

/** Chạy khi người dùng vừa nhập mã 4 số / mật khẩu xong ở popup hết phiên → màn hình đang báo lỗi tự tải lại. */
export function useSessionRenewed(run: () => void): void {
  const ref = useRef(run);
  ref.current = run;
  useEffect(() => {
    const on = () => ref.current();
    window.addEventListener(SESSION_RENEWED_EVENT, on);
    return () => window.removeEventListener(SESSION_RENEWED_EVENT, on);
  }, []);
}
