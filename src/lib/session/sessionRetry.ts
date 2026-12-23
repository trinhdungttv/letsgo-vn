// Bọc fetch của client Supabase: request bị từ chối vì hết phiên → chờ popup mã 4 số (relogin.ts) rồi TỰ GỬI LẠI
// đúng request đó. Nhờ vậy ghi chú / form đang lưu dở không mất và từng màn hình không phải tự xử lý.
// Gửi lại an toàn: lệnh vừa lỗi đã bị database huỷ trọn, chưa ghi gì.
import { getStoredSessionToken } from '../sessionToken';
import { isRestRequest, TOKEN_HEADER } from '../writeGuard';
import { ensureSession, sessionErrorKind } from './relogin';

/** Đăng nhập lại bằng mật khẩu thì token đổi → thay token cũ nằm trong thân request (p_token) và header bằng token đang dùng. */
export function swapToken(init: RequestInit | undefined, token: string | null): RequestInit | undefined {
  if (!init || !token) return init;
  const out: RequestInit = { ...init };
  if (typeof init.body === 'string') {
    try {
      const body = JSON.parse(init.body) as Record<string, unknown> | null;
      if (body && typeof body === 'object' && 'p_token' in body && body.p_token !== token) {
        out.body = JSON.stringify({ ...body, p_token: token });
      }
    } catch { /* thân không phải JSON → giữ nguyên */ }
  }
  const headers = new Headers(init.headers);
  if (headers.has(TOKEN_HEADER)) {
    headers.set(TOKEN_HEADER, token);
    out.headers = headers;
  }
  return out;
}

export function withSessionRetry(
  base: typeof fetch,
  ensure: typeof ensureSession = ensureSession,
  getToken: () => string | null = getStoredSessionToken,
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const res = await base(input, init);
    if (res.ok || !isRestRequest(url)) return res;
    const err = await res.clone().json().catch(() => null) as { message?: unknown; code?: unknown } | null;
    const kind = sessionErrorKind(String(err?.message ?? ''), String(err?.code ?? ''));
    if (!kind || !(await ensure({ kind }))) return res;
    return base(input, swapToken(init, getToken()));
  };
}

/**
 * fetch cho các route /api của app (ghi âm, AI, ảnh 360, bản đồ…): server trả 401 vì hết phiên → chờ popup mã 4 số
 * rồi tự gửi lại. 401 vì lý do khác (phiên vẫn còn) thì trả nguyên kết quả.
 */
export async function apiFetch(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (res.status !== 401 || !(await ensureSession({ kind: 'denied' }))) return res;
  return fetch(url, swapToken(init, getStoredSessionToken()));
}
