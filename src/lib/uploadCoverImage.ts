// Tải ảnh cover từ máy: thu nhỏ rồi lưu Cloudflare R2 (thư mục mirror/); R2 chưa cài / lỗi → bucket avatars của Supabase.
import { supabase } from './supabase';
import { resizeImage } from './imageResize';
import { r2PutFiles, r2Status } from './r2Upload';

export async function uploadCoverImage(file: File): Promise<string> {
  const img = await resizeImage(file, { max: 1600, quality: 0.84 });
  const month = new Date().toISOString().slice(0, 7);
  const key = `mirror/${month}/up-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${img.ext}`;
  if ((await r2Status()).enabled) {
    try {
      const [url] = await r2PutFiles([{ key, blob: img.blob, contentType: img.blob.type || 'image/jpeg' }]);
      return url;
    } catch (e) {
      console.warn('Cloudflare R2 lỗi — lưu Supabase thay:', (e as Error).message);
    }
  }
  const bucket = supabase.storage.from('avatars');
  const { error } = await bucket.upload(key, img.blob, { upsert: false, contentType: img.blob.type, cacheControl: '31536000' });
  if (error) throw new Error(error.message);
  return bucket.getPublicUrl(key).data.publicUrl;
}
