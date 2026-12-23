// Canh phiên đăng nhập cho toàn app (gắn ở gốc App): hết hạn → popup nhập MÃ 4 SỐ, nhập đúng là dùng tiếp ngay tại chỗ,
// không phải đăng xuất, không mất chữ đang gõ dở (migration 236). Kiểm khi mở app, đúng lúc phiên hết hạn, khi quay lại
// tab / có mạng lại, và khi 1 thao tác bất kỳ bị server báo hết phiên (lib/session/sessionRetry.ts).
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { parseShareHash } from '../../lib/costPlan/api';
import { parseSurveyShareHash } from '../../lib/kcnSurvey/share';
import { parseApplyHash } from '../../lib/recruit/publicLink';
import { sessionStatus } from '../../lib/session/api';
import { ensureSession, registerSessionGate, SESSION_RENEWED_EVENT, settleRelogin, type SessionState } from '../../lib/session/relogin';
import { getStoredSessionToken } from '../../lib/sessionToken';
import ReloginDialog from './ReloginDialog';

/** Quay lại tab: hỏi lại server sớm nhất sau chừng này. */
const WAKE_GAP_MS = 30_000;
/** setTimeout chỉ chứa được ~24,8 ngày. */
const MAX_TIMER_S = 2_000_000;

/** Link chia sẻ mở không cần đăng nhập (#/p, #/ks, #/apply) → không canh phiên. */
const isPublicLink = () => {
  const h = window.location.hash;
  return !!(parseShareHash(h) || parseSurveyShareHash(h) || parseApplyHash(h));
};

export default function SessionGate() {
  const { user } = useAuth();
  const [publicLink, setPublicLink] = useState(isPublicLink);
  const [dialog, setDialog] = useState<{ canPin: boolean } | null>(null);
  const isOpen = useRef(false);
  isOpen.current = !!dialog;

  useEffect(() => {
    const sync = () => setPublicLink(isPublicLink());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);

  const userId = publicLink ? null : user?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    let last = 0;
    let canPin = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const check = async (): Promise<SessionState> => {
      last = Date.now();
      const st = await sessionStatus(getStoredSessionToken());
      if (!alive) return 'unknown';
      canPin = st.canPin;
      if (st.state === 'ok') {
        // Hẹn đúng lúc phiên hết hạn thì hỏi lại → popup hiện ngay cả khi đang để yên màn hình
        clearTimeout(timer);
        timer = setTimeout(() => void ensureSession(), Math.min(st.secondsLeft + 2, MAX_TIMER_S) * 1000);
      }
      return st.state;
    };

    const unregister = registerSessionGate({ check, open: () => setDialog({ canPin }) });
    void ensureSession();

    const onWake = () => {
      if (document.visibilityState !== 'visible') return;
      if (isOpen.current) {
        // Đã đăng nhập lại ở tab khác → tự đóng popup ở tab này
        void check().then(s => { if (s === 'ok' && isOpen.current) { setDialog(null); settleRelogin(true); } });
      } else if (Date.now() - last > WAKE_GAP_MS) void ensureSession();
    };
    const onRenewed = () => void check();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener(SESSION_RENEWED_EVENT, onRenewed);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener(SESSION_RENEWED_EVENT, onRenewed);
      setDialog(null);
      unregister();
    };
  }, [userId]);

  if (!dialog || !userId) return null;
  return <ReloginDialog canPin={dialog.canPin} onDone={ok => { setDialog(null); settleRelogin(ok); }} />;
}
