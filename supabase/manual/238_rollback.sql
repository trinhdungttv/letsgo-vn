-- HOÀN TÁC migration 238: gỡ cổng chỉ đọc của app Tony. Không ảnh hưởng dữ liệu khách hàng của Let's Go.
-- Sau khi chạy: gõ @ bên app Tony không còn ra khách Let's Go, tên đã nhắc trong trang vẫn còn chữ.

BEGIN;
DROP FUNCTION IF EXISTS tony_read(text, text, uuid);
DROP FUNCTION IF EXISTS tony_link_new_key();
DROP TABLE IF EXISTS tony_link;     -- chỉ chứa dấu vân của khoá, không có dữ liệu khách hàng
COMMIT;
NOTIFY pgrst, 'reload schema';
