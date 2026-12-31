-- 238: Cổng CHỈ ĐỌC cho app Tony (tonydung.vn) xem khách hàng + người liên hệ của Let's Go.
--
-- Có mất dữ liệu hiện có không? KHÔNG. Chỉ thêm 1 bảng nhỏ (tony_link) và 2 hàm, không đụng bảng nào đang có.
-- Có rollback được không? CÓ, chạy supabase/manual/238_rollback.sql (gỡ xong thì app Tony hết xem được, Let's Go không đổi gì).
--
-- Cách hoạt động:
--   • Máy chủ của app Tony gọi hàm tony_read() kèm một khoá riêng. Sai khoá → bị từ chối.
--   • Database chỉ giữ DẤU VÂN của khoá (sha256), không giữ khoá. Khoá thật chỉ hiện 1 lần lúc tạo.
--   • Hàm khai báo STABLE: Postgres tự chặn mọi lệnh thêm / sửa / xoá bên trong nó.
--   • Chỉ trả các cột liệt kê bên dưới. KHÔNG trả lương, tỷ lệ khoán, công nợ, tài chính, tài khoản nhân viên.
--   • Không phụ thuộc luật (RLS) của các bảng → sau này khoá bảng contacts / clients thì cổng này vẫn chạy.
--
-- Chạy lại file này an toàn: khoá đang dùng được GIỮ NGUYÊN.
-- Muốn đổi khoá (lộ khoá / quên khoá):  SELECT tony_link_new_key();   → khoá cũ hết hiệu lực ngay.

BEGIN;

CREATE TABLE IF NOT EXISTS tony_link (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),   -- luôn chỉ có 1 dòng
  key_hash   text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tony_link ENABLE ROW LEVEL SECURITY;            -- không có luật nào = không ai đọc được qua API
REVOKE ALL ON tony_link FROM PUBLIC, anon, authenticated;

-- Tạo khoá mới, trả về khoá thật đúng 1 lần. Chỉ chạy được trong SQL Editor.
CREATE OR REPLACE FUNCTION tony_link_new_key() RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_key text := 'tony_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  INSERT INTO public.tony_link (id, key_hash) VALUES (true, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  ON CONFLICT (id) DO UPDATE SET key_hash = EXCLUDED.key_hash, created_at = now();
  RETURN v_key;
END $$;
REVOKE ALL ON FUNCTION tony_link_new_key() FROM PUBLIC, anon, authenticated;

-- p_action: 'list'   → mọi người liên hệ (tệp Khách hàng, đang làm việc) + mọi công ty chưa lưu trữ, bản rút gọn
--           'person' → 1 người liên hệ   · 'client' → 1 công ty            (không có → null)
CREATE OR REPLACE FUNCTION tony_read(p_key text, p_action text, p_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  -- Cột được phép đọc. Cột nào database chưa có thì trả null, không báo lỗi.
  c_person constant text[] := ARRAY['id','name','nickname','role','phone','zalo_phone','email','avatar_url','social_link','tier','is_active','kind',
    'address','map_link','province','origin_province','birthday','birthday_remind_days','gender','education','hobbies','habits','personality','mbti',
    'notes','remember_notes','context','last_interaction_at','created_at','updated_at'];
  c_client constant text[] := ARRAY['id','name','client_type','cooperation_status','suspension_reason','suspended_from','archived_at','star_rating',
    'industry','industrial_zones','service_type','manager','crm_owner','phone','email','map_link','website_url','facebook_url',
    'contract_start','contract_end','notes','updated_at'];
  c_log constant text[] := ARRAY['id','contact_id','contact_person','contact_type','channel','initiated_by','log_date','content',
    'followup','followup_due','followup_done','created_by_name','created_at'];
  v jsonb;
BEGIN
  IF p_key IS NULL OR NOT EXISTS (
    SELECT 1 FROM tony_link t WHERE t.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  ) THEN
    RAISE EXCEPTION 'tony_link: sai khoa' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'list' THEN
    RETURN jsonb_build_object(
      'people', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', c.id, 'name', c.name, 'nickname', j->>'nickname', 'role', j->>'role', 'phone', j->>'phone', 'email', j->>'email',
          'avatar_url', j->>'avatar_url', 'tier', j->>'tier',
          'companies', COALESCE((SELECT jsonb_agg(k.name ORDER BY cc.created_at, k.name)
                                 FROM contact_clients cc JOIN clients k ON k.id = cc.client_id WHERE cc.contact_id = c.id), '[]'::jsonb)
        ) ORDER BY j->>'last_interaction_at' DESC NULLS LAST, j->>'updated_at' DESC, c.id)
        FROM contacts c CROSS JOIN LATERAL to_jsonb(c) j
        WHERE c.is_active IS NOT FALSE AND COALESCE(j->>'kind', 'client') = 'client'), '[]'::jsonb),
      'clients', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', k.id, 'name', k.name, 'client_type', j->>'client_type', 'cooperation_status', j->>'cooperation_status',
          'industrial_zones', j->'industrial_zones', 'phone', j->>'phone',
          'branch', (SELECT b.name FROM branches b WHERE b.id::text = j->>'branch_id')
        ) ORDER BY (j->>'client_type' = 'prospect'), k.name, k.id)
        FROM clients k CROSS JOIN LATERAL to_jsonb(k) j
        WHERE j->>'archived_at' IS NULL), '[]'::jsonb)
    );

  ELSIF p_action = 'person' THEN
    SELECT (SELECT jsonb_object_agg(f, j->f) FROM unnest(c_person) f) || jsonb_build_object(
      'group', (SELECT jsonb_build_object('name', g.name, 'color', g.color) FROM cskh_groups g WHERE g.id::text = j->>'group_id'),
      'owner', (SELECT u.full_name FROM app_users u WHERE u.id::text = j->>'owner_id'),
      'clients', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'is_primary', cc.is_primary) ORDER BY cc.created_at, k.name)
                           FROM contact_clients cc JOIN clients k ON k.id = cc.client_id WHERE cc.contact_id = c.id), '[]'::jsonb),
      'dates', COALESCE((SELECT jsonb_agg(to_jsonb(d) - 'contact_id') FROM contact_special_dates d
                         WHERE d.contact_id = c.id AND (to_jsonb(d)->>'is_archived') IS DISTINCT FROM 'true'), '[]'::jsonb),
      'logs', COALESCE((SELECT jsonb_agg(x.o) FROM (
                 SELECT (SELECT jsonb_object_agg(f, to_jsonb(l)->f) FROM unnest(c_log) f) o FROM cskh_logs l
                 WHERE l.contact_id = c.id AND (to_jsonb(l)->>'is_archived') IS DISTINCT FROM 'true'
                 ORDER BY l.log_date DESC, l.created_at DESC LIMIT 50) x), '[]'::jsonb))
    INTO v FROM contacts c CROSS JOIN LATERAL to_jsonb(c) j WHERE c.id = p_id;
    RETURN v;

  ELSIF p_action = 'client' THEN
    SELECT (SELECT jsonb_object_agg(f, j->f) FROM unnest(c_client) f) || jsonb_build_object(
      'branch', (SELECT b.name FROM branches b WHERE b.id::text = j->>'branch_id'),
      'people', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'role', to_jsonb(c)->>'role', 'phone', to_jsonb(c)->>'phone',
                            'avatar_url', to_jsonb(c)->>'avatar_url', 'tier', to_jsonb(c)->>'tier', 'is_primary', cc.is_primary, 'is_active', c.is_active)
                            ORDER BY cc.is_primary DESC, c.is_active DESC, c.name)
                          FROM contact_clients cc JOIN contacts c ON c.id = cc.contact_id WHERE cc.client_id = k.id), '[]'::jsonb),
      'contracts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'scope', h.scope, 'start_date', h.start_date, 'end_date', h.end_date)
                               ORDER BY h.end_date DESC NULLS LAST, h.id)
                             FROM client_contracts h WHERE h.client_id = k.id AND h.deleted_at IS NULL AND h.terminated_at IS NULL), '[]'::jsonb),
      'logs', COALESCE((SELECT jsonb_agg(x.o) FROM (
                 SELECT (SELECT jsonb_object_agg(f, to_jsonb(l)->f) FROM unnest(c_log) f) o FROM cskh_logs l
                 WHERE l.client_id = k.id AND (to_jsonb(l)->>'is_archived') IS DISTINCT FROM 'true'
                 ORDER BY l.log_date DESC, l.created_at DESC LIMIT 50) x), '[]'::jsonb))
    INTO v FROM clients k CROSS JOIN LATERAL to_jsonb(k) j WHERE k.id = p_id;
    RETURN v;
  END IF;

  RAISE EXCEPTION 'tony_link: khong hieu lenh' USING ERRCODE = '22023';
END $$;
REVOKE ALL ON FUNCTION tony_read(text, text, uuid) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION tony_read(text, text, uuid) TO anon;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Kết quả hiện ra chính là khoá: CHÉP NGAY, sẽ không xem lại được. (Đã có khoá từ trước thì chỉ hiện lời nhắc.)
SELECT CASE WHEN EXISTS (SELECT 1 FROM tony_link)
  THEN 'Đã có khoá, giữ nguyên. Muốn tạo khoá mới: SELECT tony_link_new_key();'
  ELSE tony_link_new_key() END AS "LETSGO_LINK_KEY (chép vào Vercel của tony-study)";
