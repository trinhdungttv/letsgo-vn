-- ============================================================================
-- 236 — Hết phiên đăng nhập: nhập MÃ 4 SỐ để dùng tiếp (không phải đăng xuất rồi đăng nhập lại)
-- Chạy tay trong Supabase → SQL Editor (dán nguyên nội dung). Chạy lại nhiều lần vẫn an toàn (idempotent).
--
-- Dùng CHUNG mã 4 số đã có của từng người (quick_note_lock_pins — migration 196: khoá Ghi chú, xoá chuyến khảo sát).
-- Không tạo mã mới. Sai 5 lần → tạm khoá 15 phút (lần sau gấp đôi, tối đa 24 giờ), đếm chung với Ghi chú.
--
-- Chốt an toàn — mã 4 số KHÔNG thay mật khẩu:
--   • Chỉ gia hạn được phiên CŨ của chính máy đó (phải còn giữ token 64 ký tự). Máy lạ / đã bấm Đăng xuất → cần mật khẩu.
--   • Phiên hết hạn quá 60 ngày → cần mật khẩu.
--   • Tài khoản bị khoá → không gia hạn được. Đổi mật khẩu → mọi phiên cũ phải nhập mật khẩu mới khi hết hạn.
--
-- Hàm mới:
--   app_session_status(token)      → { state: 'ok' | 'expired', seconds_left, can_pin }
--   app_session_renew(token, pin)  → { ok: true, user, seconds_left } | { ok: false, reason, remaining | seconds }
-- Đổi: verify_login / verify_google_login trước đây dọn phiên NGAY khi hết hạn → nay giữ thêm 60 ngày để gia hạn được.
--
-- Có mất dữ liệu hiện có không? KHÔNG — chỉ thêm 1 cột vào app_sessions, 2 hàm, 1 trigger. Cần chạy SAU 061, 196.
-- Rollback: cuối file.
-- ============================================================================
SET search_path = public, extensions;

-- ── 1. Phiên nào còn được gia hạn bằng mã 4 số ─────────────────────────────
ALTER TABLE app_sessions ADD COLUMN IF NOT EXISTS renewable boolean NOT NULL DEFAULT true;

-- Đổi mật khẩu → các phiên đang có vẫn chạy tới hết hạn (như cũ) nhưng không gia hạn bằng mã được nữa
CREATE OR REPLACE FUNCTION app_sessions_password_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
BEGIN
  UPDATE app_sessions SET renewable = false WHERE user_id = NEW.id AND renewable;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION app_sessions_password_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_app_sessions_password_changed ON app_users;
CREATE TRIGGER trg_app_sessions_password_changed
  AFTER UPDATE ON app_users
  FOR EACH ROW WHEN (OLD.password IS DISTINCT FROM NEW.password)
  EXECUTE FUNCTION app_sessions_password_changed();

-- ── 2. Giữ phiên hết hạn thêm 60 ngày ──────────────────────────────────────
-- Sửa đúng 1 dòng dọn dẹp trong hàm đang chạy (không chép lại cả hàm → không đè lên bản mới hơn nếu có).
DO $do$
DECLARE
  f regprocedure;
  src text;
  fixed text;
BEGIN
  FOREACH f IN ARRAY ARRAY[to_regprocedure('public.verify_login(text,text)'), to_regprocedure('public.verify_google_login()')] LOOP
    CONTINUE WHEN f IS NULL;
    src := pg_get_functiondef(f);
    CONTINUE WHEN src ~ 'expires_at\s*<\s*now\(\)\s*-\s*interval';   -- đã sửa rồi
    fixed := regexp_replace(src, 'expires_at\s*<\s*now\(\)', 'expires_at < now() - interval ''60 days''', 'g');
    IF fixed = src THEN
      RAISE EXCEPTION 'Không thấy dòng dọn phiên trong hàm % — báo lại để sửa migration', f;
    END IF;
    EXECUTE fixed;
  END LOOP;
END $do$;

-- ── 3. Phiên còn hạn không? ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app_session_status(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  s app_sessions%ROWTYPE;
  v_active boolean;
BEGIN
  SELECT * INTO s FROM app_sessions WHERE token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('state', 'expired', 'can_pin', false); END IF;
  SELECT coalesce(u.is_active, true) INTO v_active FROM app_users u WHERE u.id = s.user_id;
  IF coalesce(v_active, false) AND s.expires_at > now() THEN
    RETURN jsonb_build_object('state', 'ok', 'seconds_left', floor(extract(epoch FROM (s.expires_at - now())))::int);
  END IF;
  RETURN jsonb_build_object('state', 'expired', 'can_pin',
    coalesce(v_active, false) AND s.renewable AND s.expires_at > now() - interval '60 days'
    AND EXISTS (SELECT 1 FROM quick_note_lock_pins p WHERE p.user_id = s.user_id));
END $$;
REVOKE ALL ON FUNCTION app_session_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_session_status(text) TO anon, authenticated;

-- ── 4. Gia hạn bằng mã 4 số ────────────────────────────────────────────────
-- Giữ NGUYÊN token (chỉ đẩy hạn thêm 7 ngày) → các tab khác và việc đang làm dở chạy tiếp ngay.
-- Sai mã thì trả jsonb, KHÔNG dùng RAISE (raise sẽ huỷ luôn việc đếm số lần sai).
CREATE OR REPLACE FUNCTION app_session_renew(p_token text, p_pin text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_user app_users%ROWTYPE;
  chk jsonb;
BEGIN
  SELECT u.* INTO v_user
  FROM app_sessions s JOIN app_users u ON u.id = s.user_id
  WHERE s.token = p_token AND s.renewable AND s.expires_at > now() - interval '60 days'
    AND coalesce(u.is_active, true) = true;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'need_password'); END IF;

  chk := qn_lock_check(v_user.id, p_pin, 'pin');
  IF NOT coalesce((chk->>'ok')::boolean, false) THEN RETURN chk; END IF;

  UPDATE app_sessions SET expires_at = now() + interval '7 days' WHERE token = p_token;
  RETURN jsonb_build_object('ok', true, 'seconds_left', 7 * 24 * 3600, 'user', jsonb_build_object(
    'id', v_user.id, 'username', v_user.username, 'full_name', v_user.full_name, 'role', v_user.role, 'email', v_user.email));
END $$;
REVOKE ALL ON FUNCTION app_session_renew(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_session_renew(text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- Kiểm tra sau khi chạy (phải ra: expired):
SELECT app_session_status('thu') ->> 'state' AS ket_qua;

-- Rollback:
--   DROP FUNCTION IF EXISTS app_session_renew(text, text);
--   DROP FUNCTION IF EXISTS app_session_status(text);
--   DROP TRIGGER IF EXISTS trg_app_sessions_password_changed ON app_users;
--   DROP FUNCTION IF EXISTS app_sessions_password_changed();
--   ALTER TABLE app_sessions DROP COLUMN IF EXISTS renewable;
--   (verify_login giữ phiên cũ 60 ngày thì vô hại — không cần trả lại)
