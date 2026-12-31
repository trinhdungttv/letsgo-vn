-- HOÀN TÁC migration 237 — CHỈ chạy khi tab Lịch sử hỏng và cần dùng gấp.
-- Lưu ý: chạy file này là MỞ LẠI lỗ hổng (không cần đăng nhập vẫn đọc / khôi phục được).

BEGIN;

DROP POLICY IF EXISTS dh_select_anon ON data_history;
DROP POLICY IF EXISTS dh_select_auth ON data_history;
CREATE POLICY dh_select_anon ON data_history FOR SELECT TO anon USING (true);
CREATE POLICY dh_select_auth ON data_history FOR SELECT TO authenticated USING (true);

-- Trả dh_time_machine về bản migration 090 (không kiểm quyền)
CREATE OR REPLACE FUNCTION dh_time_machine(p_table TEXT, p_time TIMESTAMPTZ, p_apply BOOLEAN DEFAULT false)
RETURNS TABLE(record_id TEXT, action TEXT, snapshot JSONB)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r RECORD;
BEGIN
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
