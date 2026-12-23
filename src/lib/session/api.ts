// Hỏi phiên còn hạn không / gia hạn phiên bằng mã 4 số — 2 hàm DB của migration 236.
import { supabase } from '../supabase';
import type { AppUser } from '../types';
import { lockFailText, type LockFail } from '../quickNotes/lock';
import type { SessionState } from './relogin';

export interface SessionStatus {
  state: SessionState;
  /** còn hạn: còn bao nhiêu giây */
  secondsLeft: number;
  /** hết hạn: máy này còn gia hạn bằng mã 4 số được (đã đặt mã, phiên cũ chưa quá 60 ngày…) */
  canPin: boolean;
}

export async function sessionStatus(token: string | null): Promise<SessionStatus> {
  if (!token) return { state: 'expired', secondsLeft: 0, canPin: false };
  const { data, error } = await supabase.rpc('app_session_status', { p_token: token });
  const d = data as { state?: string; seconds_left?: number; can_pin?: boolean } | null;
  // Lỗi mạng / chưa chạy migration 236 → không kết luận là hết phiên
  if (error || (d?.state !== 'ok' && d?.state !== 'expired')) return { state: 'unknown', secondsLeft: 0, canPin: false };
  return { state: d.state, secondsLeft: Number(d.seconds_left) || 0, canPin: !!d.can_pin };
}

export type RenewResult =
  | { ok: true; user: Partial<AppUser> }
  /** needPassword = mã 4 số không dùng được cho phiên này → chuyển sang nhập mật khẩu */
  | { ok: false; message: string; needPassword: boolean };

export async function renewWithPin(token: string, pin: string): Promise<RenewResult> {
  const { data, error } = await supabase.rpc('app_session_renew', { p_token: token, p_pin: pin });
  if (error) return { ok: false, message: 'Không kết nối được máy chủ — thử lại.', needPassword: false };
  const d = (data ?? {}) as { ok?: boolean; user?: Partial<AppUser>; reason?: string; remaining?: number; seconds?: number };
  if (d.ok) return { ok: true, user: d.user ?? {} };
  if (d.reason === 'need_password') return { ok: false, message: 'Phiên cũ không gia hạn bằng mã được nữa — nhập mật khẩu đăng nhập.', needPassword: true };
  const text = lockFailText({ reason: d.reason, remaining: d.remaining, seconds: d.seconds } as LockFail) ?? 'Sai mã';
  return { ok: false, message: text, needPassword: d.reason === 'no_pin' };
}
