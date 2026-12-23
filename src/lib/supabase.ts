import { createClient } from '@supabase/supabase-js';
import { mirroringFetch } from './mirrorImages';
import { withWriteGuard } from './writeGuard';
import { withSessionRetry } from './session/sessionRetry';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY');
}

// App không dùng phiên Supabase Auth: mọi request chạy bằng anon key + session token riêng (verify_login).
// Tắt hẳn phần Auth của client chính để phiên Google OAuth (lib/googleLogin.ts, client riêng) không bao giờ
// lọt vào đây — nếu lọt, request sẽ chạy role `authenticated` thay vì `anon` và RLS hiện có bị lệch.
// Mọi lệnh ghi có cột ảnh với link ngoài (Facebook…) được tự tải về kho Cloudflare R2 trước khi lưu (lib/mirrorImages.ts);
// chưa cài R2 hoặc lỗi thì giữ link gốc như cũ.
// withWriteGuard (migration 218): gắn token người dùng vào mọi request /rest/v1 để lịch sử biết AI sửa; vai trò
// chỉ xem (Ban Điều Hành) bị chặn mọi lệnh ghi ngay tại đây.
// withSessionRetry (migration 236): request lỗi vì hết phiên → chờ popup nhập mã 4 số rồi tự gửi lại.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: withSessionRetry(withWriteGuard(mirroringFetch)) },
});
