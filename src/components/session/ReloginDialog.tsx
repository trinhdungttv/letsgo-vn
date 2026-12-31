// Popup "Hết phiên đăng nhập": nhập mã 4 số (mã khoá Ghi chú nhanh — mỗi người 1 mã dùng chung cả hệ thống).
// Mã không dùng được (chưa đặt mã, phiên cũ quá 60 ngày, vừa đổi mật khẩu…) → nhập mật khẩu ngay tại đây.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Lock } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { isPin, PIN_LEN } from '../../lib/quickNotes/lock';
import PinBoxes from '../quickNotes/PinBoxes';

export default function ReloginDialog({ canPin, onDone }: { canPin: boolean; onDone: (ok: boolean) => void }) {
  const { user, login, logout, renewSession } = useAuth();
  const [mode, setMode] = useState<'pin' | 'password'>(canPin ? 'pin' : 'password');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  // Mở popup / đổi kiểu nhập / vừa nhập sai → con trỏ về đúng ô
  useEffect(() => {
    if (!busy) (mode === 'pin' ? pinRef : pwRef).current?.focus();
  }, [mode, busy]);

  // Esc = Để sau; chặn trước để không đóng luôn cửa sổ đang mở phía dưới
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      if (!busy) onDone(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onDone]);

  if (!user) return null;

  const submitPin = async (value: string) => {
    if (busy || !isPin(value)) return;
    setBusy(true);
    setErr(null);
    const res = await renewSession(value);
    if (res.ok) { onDone(true); return; }
    setBusy(false);
    setCode('');
    setErr(res.message);
    if (res.needPassword) setMode('password');
  };

  const submitPassword = async () => {
    if (busy || !password) return;
    setBusy(true);
    setErr(null);
    const error = await login(user.username, password);
    if (!error) { onDone(true); return; }
    setBusy(false);
    setPassword('');
    setErr(/^Sai /.test(error) ? 'Sai mật khẩu đăng nhập' : error);
  };

  const onCode = (v: string) => {
    setCode(v);
    if (err) setErr(null);
    if (v.length === PIN_LEN) void submitPin(v);
  };

  const switchMode = (m: 'pin' | 'password') => { setMode(m); setErr(null); setCode(''); setPassword(''); };
  const btn = 'flex-1 h-10 rounded-[10px] text-[14px] font-medium disabled:opacity-40';
  const link = 'text-[12.5px] font-medium text-[#0071E3] hover:underline disabled:opacity-40';
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  return createPortal(
    // Chặn sự kiện lan ra ngoài: menu / cửa sổ đang mở phía dưới không tự đóng, phím số không lọt sang bàn phím mã khác
    <div className="fixed inset-0 z-[10000] bg-black/40 flex items-center justify-center p-4" data-app-blocker data-qn-keep data-qn-confirm
      onMouseDown={stop} onPointerDown={stop} onTouchStart={stop} onClick={stop} onKeyDown={stop}>
      <div role="alertdialog" aria-modal="true" aria-label="Hết phiên đăng nhập"
        className="qn-pop w-full max-w-[340px] bg-white rounded-[16px] p-5 text-center shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),0_24px_60px_-12px_rgba(0,0,0,0.4)]">
        <div className="mx-auto mb-2 w-10 h-10 rounded-full bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center"><Lock size={18} /></div>
        <div className="text-[16px] font-semibold text-[#1D1D1F]">Hết phiên đăng nhập</div>
        <div className="mt-1.5 text-[13px] leading-[1.45] text-[#6E6E73]">
          {mode === 'pin'
            ? <>Nhập mã 4 số của <b className="font-semibold text-[#1D1D1F]">{user.full_name || user.username}</b> để dùng tiếp.</>
            : <>Nhập mật khẩu của <b className="font-semibold text-[#1D1D1F]">{user.full_name || user.username}</b> để dùng tiếp.</>}
        </div>

        {mode === 'pin' ? (
          <PinBoxes value={code} onChange={onCode} onEnter={() => void submitPin(code)} disabled={busy} inputRef={pinRef} />
        ) : (
          <form onSubmit={e => { e.preventDefault(); void submitPassword(); }}>
            <input type="text" autoComplete="username" value={user.username} readOnly hidden />
            <input ref={pwRef} type="password" autoComplete="current-password" value={password} disabled={busy}
              onChange={e => { setPassword(e.target.value); if (err) setErr(null); }}
              placeholder="Mật khẩu đăng nhập" aria-label="Mật khẩu đăng nhập"
              className="mt-4 w-full h-10 px-3 rounded-[10px] bg-black/[0.05] text-[16px] md:text-[14px] outline-none focus:ring-2 focus:ring-[#0071E3]/60" />
          </form>
        )}

        {err && <div role="alert" className="mt-2.5 text-[12.5px] text-[#D70015]">{err}</div>}
        {mode === 'password' && !canPin && !err && (
          <div className="mt-2.5 text-[12px] leading-[1.45] text-[#86868B]">
            Lần sau chỉ cần mã 4 số. Chưa có mã thì đặt ở Ghi chú nhanh → biểu tượng chìa khoá.
          </div>
        )}

        <div className="mt-3 flex items-center justify-center gap-4">
          {canPin && (
            <button type="button" disabled={busy} className={link} onClick={() => switchMode(mode === 'pin' ? 'password' : 'pin')}>
              {mode === 'pin' ? 'Dùng mật khẩu' : 'Dùng mã 4 số'}
            </button>
          )}
          <button type="button" disabled={busy} className={link} onClick={logout}>Đăng xuất</button>
        </div>

        <div className="mt-4 flex gap-2">
          <button type="button" disabled={busy} onClick={() => onDone(false)} className={`${btn} bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.08]`}>Để sau</button>
          <button type="button" disabled={busy || (mode === 'pin' ? !isPin(code) : !password)}
            onClick={() => void (mode === 'pin' ? submitPin(code) : submitPassword())}
            className={`${btn} font-semibold text-white bg-[#0071E3] hover:bg-[#0077ED] inline-flex items-center justify-center gap-1.5`}>
            {busy && <Loader2 size={14} className="animate-spin" />} Tiếp tục
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
