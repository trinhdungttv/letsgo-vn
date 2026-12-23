// Hết phiên đăng nhập → hiện popup nhập mã 4 số thay vì bắt đăng xuất (migration 236).
// File này là phần "điều phối", không đụng React / mạng: chỗ nào cần phiên còn hạn thì gọi ensureSession(); popup
// (components/session/SessionGate.tsx) đăng ký qua registerSessionGate(). Nhiều chỗ cùng hỏi 1 lúc → chỉ 1 popup.

/** 'unknown' = không hỏi được server (mất mạng / chưa chạy migration 236). */
export type SessionState = 'ok' | 'expired' | 'unknown';

/**
 * Lỗi server trả về có phải do phiên không:
 * 'expired' = nói thẳng là hết phiên · 'denied' = bị từ chối quyền, CÓ THỂ do hết phiên → phải hỏi lại server mới biết.
 */
export type SessionErrorKind = 'expired' | 'denied';

export interface SessionGate {
  check: () => Promise<SessionState>;
  /** Hiện popup; popup xong thì gọi settleRelogin(). */
  open: () => void;
}

/** window event: vừa đăng nhập lại xong → màn hình đang báo lỗi hết phiên tự tải lại. */
export const SESSION_RENEWED_EVENT = 'lgvn:session-renewed';
/** Bấm "Để sau" → chừng này mới tự hiện lại (việc tự lưu chạy nền không làm popup bật liên tục). */
export const SNOOZE_MS = 2 * 60 * 1000;

let gate: SessionGate | null = null;
let pending: Promise<boolean> | null = null;
let settle: ((ok: boolean) => void) | null = null;
let snoozeUntil = 0;
let explicit = false;

export function registerSessionGate(g: SessionGate): () => void {
  gate = g;
  return () => {
    if (gate !== g) return;
    gate = null;
    // Popup bị gỡ (đăng xuất…) → trả lời cho các việc đang chờ, không để treo mãi
    settle?.(false);
  };
}

/** Popup báo kết quả: true = đã đăng nhập lại, false = "Để sau" / đăng xuất. */
export function settleRelogin(ok: boolean, now = Date.now()): void {
  snoozeUntil = ok ? 0 : now + SNOOZE_MS;
  settle?.(ok);
  if (ok) {
    try { window.dispatchEvent(new CustomEvent(SESSION_RENEWED_EVENT)); } catch { /* môi trường không có window (test) */ }
  }
}

/**
 * Kiểm phiên, hết hạn thì hiện popup và CHỜ người dùng nhập xong. true = phiên dùng được, đáng thử lại việc vừa lỗi.
 * `force` = người dùng tự bấm nút → hiện cả khi vừa "Để sau".
 */
export function ensureSession({ kind, force = false }: { kind?: SessionErrorKind; force?: boolean } = {}): Promise<boolean> {
  // Đang có lượt kiểm khác chạy: dùng chung kết quả, nhưng vẫn ghi nhận "server đã nói thẳng là hết phiên"
  if (pending) { explicit = explicit || kind === 'expired'; return pending; }
  const g = gate;
  if (!g || (!force && Date.now() < snoozeUntil)) return Promise.resolve(false);
  explicit = kind === 'expired';
  pending = (async () => {
    const state = await g.check().catch((): SessionState => 'unknown');
    // Phiên vẫn còn: báo "hết phiên" nghĩa là tab khác vừa gia hạn xong → thử lại; bị từ chối quyền thì đúng là thiếu quyền
    if (state === 'ok') return explicit;
    if (state === 'unknown' && !explicit) return false;
    if (gate !== g) return false;
    return new Promise<boolean>(resolve => { settle = resolve; g.open(); });
  })().finally(() => { pending = null; settle = null; });
  return pending;
}

/** Nút "Thử lại" trên màn hình đang báo lỗi: lỗi do hết phiên thì mở popup trước (kể cả vừa bấm "Để sau"). */
export async function retryWithSession(error: string | null | undefined, retry: () => unknown): Promise<void> {
  if (error && sessionErrorKind(error) === 'expired') await ensureSession({ kind: 'expired', force: true });
  await retry();
}

/** Phân loại lỗi của Supabase REST / RPC (câu RAISE trong migration 061, 157, 188… và lỗi RLS của Văn phòng Orient). */
export function sessionErrorKind(message: string, code?: string): SessionErrorKind | null {
  if (/phiên đăng nhập.*(hết hạn|không hợp lệ)/i.test(message)) return 'expired';
  if (/khong co quyen \(yeu cau dang nhap/i.test(message) || /không có quyền xem tổng hợp/i.test(message)) return 'denied';
  if (code === '42501' && /row-level security/i.test(message)) return 'denied';
  return null;
}
