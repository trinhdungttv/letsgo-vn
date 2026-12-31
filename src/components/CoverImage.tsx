// Ảnh cover có khung thay thế khi link hỏng (hết hạn, nguồn chặn…) thay cho icon ảnh vỡ của trình duyệt.
import { useState, type ImgHTMLAttributes } from 'react';
import { ImageOff } from 'lucide-react';

type Props = ImgHTMLAttributes<HTMLImageElement> & { src: string; compact?: boolean };

export default function CoverImage({ src, compact, alt = '', ...rest }: Props) {
  // Nhớ link nào đã lỗi → đổi sang link khác là tự thử lại
  const [badSrc, setBadSrc] = useState<string | null>(null);
  if (badSrc === src) {
    return (
      <div title="Ảnh không tải được — link đã hỏng" className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gray-100 text-[#999]">
        <ImageOff size={compact ? 14 : 20} />
        {!compact && <span className="text-[11px]">Ảnh bị lỗi — sửa để thay ảnh khác</span>}
      </div>
    );
  }
  return <img {...rest} src={src} alt={alt} onError={() => setBadSrc(src)} />;
}
