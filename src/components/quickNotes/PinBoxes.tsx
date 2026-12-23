// 4 ô nhập mã 4 số — dùng chung cho khoá Ghi chú (PinDialog) và popup hết phiên đăng nhập (session/SessionGate).
import type { RefObject } from 'react';
import { cleanPin, PIN_LEN } from '../../lib/quickNotes/lock';

export default function PinBoxes({ value, onChange, onEnter, disabled, inputRef }: {
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement>;
}) {
  return (
    <div className="relative mx-auto mt-4 flex w-max justify-center gap-2.5">
      {Array.from({ length: PIN_LEN }, (_, i) => (
        <span key={i}
          className={`w-11 h-12 rounded-[12px] flex items-center justify-center bg-black/[0.05] transition ${i === value.length && !disabled ? 'ring-2 ring-[#0071E3]/70' : ''}`}>
          {i < value.length && <span className="w-2.5 h-2.5 rounded-full bg-[#1D1D1F]" />}
        </span>
      ))}
      {/* Ô thật (trong suốt) phủ lên 4 ô: bàn phím số trên điện thoại, dán được, không gợi ý lưu mật khẩu */}
      <input ref={inputRef} autoFocus value={value} disabled={disabled} aria-label="Mã 4 số"
        inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={PIN_LEN}
        onChange={e => onChange(cleanPin(e.target.value))}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } }}
        className="absolute inset-0 w-full h-full opacity-0 text-[16px] cursor-default" />
    </div>
  );
}
