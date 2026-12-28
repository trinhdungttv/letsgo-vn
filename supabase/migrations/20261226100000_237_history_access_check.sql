-- 237: Kiểm quyền cho lịch sử dữ liệu (bảng data_history) và Cỗ máy thời gian (dh_time_machine).
--
-- Cả hai đọc mã phiên từ header x-letsgo-token mà app đã gửi sẵn ở mọi request /rest/v1 (lib/writeGuard.ts)
-- → KHÔNG cần đổi code giao diện, chạy SQL này là có hiệu lực ngay.
--
--   • Đọc lịch sử + XEM TRƯỚC cỗ máy thời gian: admin, hoặc vai trò được cấp mục "Lịch sử" trong ma trận phân quyền.
--   • THỰC HIỆN khôi phục bằng cỗ máy thời gian: chỉ admin.
--
-- Không xoá, không sửa dòng dữ liệu nào. Hoàn tác: supabase/manual/237_rollback.sql

BEGIN;

CREATE OR REPLACE FUNCTION lgvn_can_read_history() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_token text;
  v_role  text;
BEGIN
  BEGIN
    v_token := NULLIF(current_setting('request.headers', true), '')::json ->> 'x-letsgo-token';
  EXCEPTION WHEN others THEN
    RETURN false;
  END;
  IF v_token IS NULL OR v_token = '' THEN RETURN false; END IF;
  v_role := session_role(v_token);   -- NULL khi hết phiên hoặc tài khoản đã khoá
  IF v_role IS NULL THEN RETURN false; END IF;
  RETURN v_role = 'admin' OR EXISTS (
    SELECT 1 FROM role_permissions p WHERE p.role = v_role AND p.module = 'Lịch sử' AND p.level <> 'none'
  );
END $$;
GRANT EXECUTE ON FUNCTION lgvn_can_read_history() TO anon, authenticated;

-- 1) Bảng lịch sử: bỏ luật "ai cũng đọc được"
DROP POLICY IF EXISTS dh_select_anon ON data_history;
DROP POLICY IF EXISTS dh_select_auth ON data_history;
CREATE POLICY dh_select_anon ON data_history FOR SELECT TO anon USING ((SELECT lgvn_can_read_history()));
CREATE POLICY dh_select_auth ON data_history FOR SELECT TO authenticated USING ((SELECT lgvn_can_read_history()));

-- 2) Cỗ máy thời gian: giữ nguyên cách hoạt động, thêm kiểm quyền ở đầu hàm
CREATE OR REPLACE FUNCTION dh_time_machine(p_table TEXT, p_time TIMESTAMPTZ, p_apply BOOLEAN DEFAULT false)
RETURNS TABLE(record_id TEXT, action TEXT, snapshot JSONB)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  r RECORD;
  v_token text;
BEGIN
  IF p_apply IS NOT FALSE THEN
    v_token := NULLIF(current_setting('request.headers', true), '')::json ->> 'x-letsgo-token';
    PERFORM require_admin(v_token);
  ELSIF NOT lgvn_can_read_history() THEN
    RAISE EXCEPTION 'Khong co quyen (yeu cau dang nhap co quyen Lich su)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid
    WHERE tg.tgname = 'dh_track' AND c.relname = p_table AND NOT tg.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Bảng "%" không nằm trong hệ thống theo dõi lịch sử', p_table;
  END IF;

  FOR r IN
    SELECT DISTINCT ON (h.record_id) h.record_id AS rid, h.old_data
    FROM data_history h
    WHERE h.table_name = p_table AND h.happened_at > p_time AND h.record_id <> ''
    ORDER BY h.record_id, h.happened_at ASC, h.id ASC
  LOOP
    IF r.old_data IS NULL THEN
      record_id := r.rid; action := 'DELETE'; snapshot := NULL;
      IF p_apply THEN
        EXECUTE format('DELETE FROM %I WHERE id::text = $1', p_table) USING r.rid;
      END IF;
    ELSE
      record_id := r.rid; action := 'RESTORE'; snapshot := r.old_data;
      IF p_apply THEN
        EXECUTE format('DELETE FROM %I WHERE id::text = $1', p_table) USING r.rid;
        EXECUTE format(
          'INSERT INTO %I SELECT * FROM jsonb_populate_record(NULL::%I, $1)',
          p_table, p_table
        ) USING r.old_data;
      END IF;
    END IF;
    RETURN NEXT;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Kiểm tra ngay sau khi chạy (SQL Editor không có mã phiên nên phải ra: false, 0).
SELECT lgvn_can_read_history() AS khach_la_doc_duoc,
       (SELECT count(*) FROM pg_policies
         WHERE schemaname = 'public' AND tablename = 'data_history' AND qual = 'true') AS so_luat_mo_toang;
