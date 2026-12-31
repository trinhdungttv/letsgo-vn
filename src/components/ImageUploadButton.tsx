// Nút "Tải ảnh lên" đặt cạnh ô link ảnh. Đang mở ô này thì Ctrl/Cmd+V ảnh đã copy trên web cũng tự tải lên R2.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { uploadCoverImage } from '../lib/uploadCoverImage';

export default function ImageUploadButton({ onUploaded, onBusy }: { onUploaded: (url: string) => void; onBusy?: (busy: boolean) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const callbacks = useRef({ onUploaded, onBusy });
  callbacks.current = { onUploaded, onBusy };
  // Đóng / đổi hồ sơ khi đang tải dở → bỏ kết quả, không gán nhầm ảnh sang hồ sơ khác
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const upload = useCallback(async (file: File | undefined) => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError(null); callbacks.current.onBusy?.(true);
    try {
      const url = await uploadCoverImage(file);
      if (alive.current) callbacks.current.onUploaded(url);
    } catch (e) {
      setError((e as Error).message);
    }
    busyRef.current = false;
    setBusy(false); callbacks.current.onBusy?.(false);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'));
      if (!file || e.defaultPrevented) return;
      // Ô soạn thảo có định dạng tự xử lý ảnh dán của nó
      if (e.target instanceof HTMLElement && e.target.isContentEditable) return;
      // Đang gõ ở ô chữ mà bộ nhớ tạm có cả chữ (copy từ Excel, Word…) → để dán chữ như thường
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
      if (typing && e.clipboardData?.getData('text/plain')) return;
      e.preventDefault();
      void upload(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [upload]);

  return (
    <span className="shrink-0 inline-flex flex-col items-end gap-0.5">
      <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} title="Chọn ảnh từ máy, hoặc copy ảnh trên web rồi bấm Ctrl/Cmd+V"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border border-[#E8E7E2] hover:bg-[#F9F9F7] disabled:opacity-50">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {busy ? 'Đang tải…' : 'Tải / dán ảnh'}
      </button>
      {error && <span className="text-[10.5px] text-red-600">Lỗi tải ảnh: {error}</span>}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    </span>
  );
}
