// Màn hình khóa (⌘ + ⌥ + L). Mở bằng mã 4 số (mã khoá Ghi chú) hoặc mật khẩu đăng nhập.
// App phía sau giữ nguyên, chỉ bị che và khóa thao tác → không mất chữ đang gõ dở.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Lock } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { isPin, PIN_LEN } from '../../lib/quickNotes/lock';
import { unlockScreen, useScreenLocked } from '../../lib/screenLock';
import PinBoxes from '../quickNotes/PinBoxes';

export default function LockScreen() {
  const { user } = useAuth();
  const locked = useScreenLocked();
  return user && locked ? <LockDialog /> : null;
}

function LockDialog() {
  const { user, login, logout, renewSession } = useAuth();
  const [mode, setMode] = useState<'pin' | 'password'>('pin');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!busy) (mode === 'pin' ? pinRef : pwRef).current?.focus();
  }, [mode, busy]);

  // Phím bấm / dán ngoài hộp khóa không lọt xuống phím tắt của trang phía sau
  useEffect(() => {
    const swallow = (e: Event) => { if (!box.current?.contains(e.target as Node)) e.stopImmediatePropagation(); };
    const events = ['keydown', 'keyup', 'keypress', 'paste'] as const;
    events.forEach(ev => window.addEventListener(ev, swallow, true));
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    return () => {
      events.forEach(ev => window.removeEventListener(ev, swallow, true));
      root?.removeAttribute('inert');
    };
  }, []);

  if (!user) return null;

  const submitPin = async (value: string) => {
    if (busy || !isPin(value)) return;
    setBusy(true);
    setErr(null);
    const res = await renewSession(value);
    if (res.ok) { unlockScreen(); return; }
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
    if (!error) { unlockScreen(); return; }
    setBusy(false);
    setPassword('');
    setErr(/^Sai /.test(error) ? 'Sai mật khẩu đăng nhập' : error);
  };

  const onCode = (v: string) => {
    setCode(v);
    if (err) setErr(null);
    if (v.length === PIN_LEN) void submitPin(v);
  };

  const link = 'text-[12.5px] font-medium text-[#0071E3] hover:underline disabled:opacity-40';

  return createPortal(
    <div ref={box} data-app-blocker data-qn-keep data-qn-confirm
      className="fixed inset-0 z-[10001] bg-[#F5F5F7] flex items-center justify-center p-4"
      onClick={() => (mode === 'pin' ? pinRef : pwRef).current?.focus()}>
      <div role="alertdialog" aria-modal="true" aria-label="Màn hình đang khóa"
        className="w-full max-w-[340px] bg-white rounded-[16px] p-5 text-center shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),0_24px_60px_-12px_rgba(0,0,0,0.25)]">
        <div className="mx-auto mb-2 w-10 h-10 rounded-full bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center"><Lock size={18} /></div>
        <div className="text-[16px] font-semibold text-[#1D1D1F]">Màn hình đang khóa</div>
        <div className="mt-1.5 text-[13px] leading-[1.45] text-[#6E6E73]">
          Nhập {mode === 'pin' ? 'mã 4 số' : 'mật khẩu'} của <b className="font-semibold text-[#1D1D1F]">{user.full_name || user.username}</b> để mở lại.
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

        {busy && <Loader2 size={16} className="mx-auto mt-3 animate-spin text-[#86868B]" />}
        {err && <div role="alert" className="mt-2.5 text-[12.5px] text-[#D70015]">{err}</div>}

        <div className="mt-4 flex items-center justify-center gap-4">
          <button type="button" disabled={busy} className={link}
            onClick={() => { setMode(mode === 'pin' ? 'password' : 'pin'); setErr(null); setCode(''); setPassword(''); }}>
            {mode === 'pin' ? 'Dùng mật khẩu' : 'Dùng mã 4 số'}
          </button>
          <button type="button" disabled={busy} className={link} onClick={() => { unlockScreen(); logout(); }}>Đăng xuất</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
