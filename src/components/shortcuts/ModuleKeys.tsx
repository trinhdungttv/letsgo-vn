// Giữ ⌘ + ⌥ (Windows: Ctrl + Alt): hiện bảng mục, bấm phím để chuyển, L để khóa màn hình, buông ra là đóng.
import { useEffect, useRef, useState } from 'react';
import { Check, Lock, Settings } from 'lucide-react';
import type { Page } from '../../lib/types';
import { useAuth, canAccess } from '../../lib/auth';
import { MAIN_ITEMS, MORE_ITEMS, useHiddenPages, type NavItem } from '../../lib/menuItems';
import { OFFICE_NAV, OFFICE_MODULE_ENABLED, isOfficePage } from '../../modules/office-rental/pages';
import { holdsModuleKeys, isMac, keyCapOf, LOCK_KEY_CAP, MODULE_KEY_CAPS, SETTINGS_KEY_CAP } from '../../lib/moduleKeys';
import { lockScreen } from '../../lib/screenLock';

/** Chờ một chút rồi mới hiện, để tổ hợp khác (vd ⌘⌥I) không làm bảng chớp lên. */
const SHOW_AFTER = 150;
const ROW = 'flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-[9px] text-left text-[13.5px] font-medium text-[#1D1D1F] hover:bg-black/[0.05]';
const KBD = 'w-6 h-6 shrink-0 rounded-[6px] bg-black/[0.05] border border-black/[0.08] flex items-center justify-center text-[12px] font-semibold font-sans';

type Entry = NavItem & { cap: string };

/** Trang con quy về mục menu cha để đánh dấu đúng mục đang xem. */
const menuPageOf = (p: Page): string =>
  p === 'client-detail' ? 'clients' : p === 'crm-deal' || p === 'crm-board' ? 'crm-dash' : isOfficePage(p) ? 'office' : p;

export default function ModuleKeys({ currentPage, onNavigate }: { currentPage: Page; onNavigate: (p: Page) => void }) {
  const { user, rolePermissions } = useAuth();
  const { hidden } = useHiddenPages(user?.username);
  const [open, setOpen] = useState(false);
  const mac = isMac();

  // Đúng thứ tự và đúng những mục đang hiện ở menu bên trái
  const role = user?.role || 'kinhdoanh';
  const items: NavItem[] = [...MAIN_ITEMS, ...MORE_ITEMS].filter(i => canAccess(role, i.page, rolePermissions) && !hidden.includes(i.page));
  const office = OFFICE_MODULE_ENABLED ? OFFICE_NAV.find(i => canAccess(role, i.page, rolePermissions)) : undefined;
  if (office && !hidden.includes('office')) items.push({ page: office.page, label: 'Văn phòng Orient', icon: null });
  const list: Entry[] = [
    ...items.slice(0, MODULE_KEY_CAPS.length).map((item, i) => ({ ...item, cap: MODULE_KEY_CAPS[i] })),
    { page: 'settings' as Page, label: 'Cài đặt', icon: <Settings size={16} />, cap: SETTINGS_KEY_CAP },
  ];

  const ref = useRef({ list, onNavigate });
  ref.current = { list, onNavigate };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = () => { clearTimeout(timer); timer = undefined; setOpen(false); };
    const down = (e: KeyboardEvent) => {
      // Đang khóa / chờ mã hết phiên thì không cho chuyển ngầm phía sau
      if (!holdsModuleKeys(e, mac) || document.querySelector('[data-app-blocker]')) { close(); return; }
      if (e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') {
        if (!timer) timer = setTimeout(() => setOpen(true), SHOW_AFTER);
        return;
      }
      const cap = keyCapOf(e.code);
      if (cap === LOCK_KEY_CAP) {
        e.preventDefault(); e.stopPropagation();
        // Đóng bảng trước: khóa rồi thì không còn nhận được phím buông ra
        close(); lockScreen();
        return;
      }
      const target = ref.current.list.find(i => i.cap === cap);
      if (!target) { close(); return; }
      // Chặn ở lượt capture để trình soạn thảo / sơ đồ không nhận phím này
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) ref.current.onNavigate(target.page);
    };
    const up = (e: KeyboardEvent) => { if (e.key === 'Alt' || e.key === (mac ? 'Meta' : 'Control')) close(); };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', close);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', close);
    };
  }, [mac]);

  if (!open) return null;
  const current = menuPageOf(currentPage);
  const isOn = (p: Page) => menuPageOf(p) === current;

  return (
    <div className="fixed inset-0 z-[9999] bg-black/30 flex items-center justify-center p-4">
      <div role="menu" aria-label="Chuyển mục" className="w-full max-w-[320px] max-h-full overflow-y-auto p-2 bg-white rounded-[16px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.1),0_24px_60px_-12px_rgba(0,0,0,0.4)]">
        <p className="px-2.5 pt-1.5 pb-2 text-[12px] font-semibold text-[#86868B]">Chuyển mục</p>
        {list.map(item => (
          <button key={item.page} type="button" role="menuitem" className={`${ROW} ${isOn(item.page) ? 'bg-black/[0.06]' : ''}`}
            onClick={() => { setOpen(false); onNavigate(item.page); }}>
            <kbd className={KBD}>{item.cap}</kbd>
            <span className="w-5 flex justify-center text-[#86868B]">{item.icon}</span>
            <span className="flex-1 truncate">{item.label}</span>
            {isOn(item.page) && <Check size={15} strokeWidth={2.5} className="text-[#0071E3]" aria-hidden />}
          </button>
        ))}
        <button type="button" role="menuitem" className={`${ROW} mt-1.5`} onClick={() => { setOpen(false); lockScreen(); }}>
          <kbd className={KBD}>{LOCK_KEY_CAP}</kbd>
          <span className="w-5 flex justify-center text-[#86868B]"><Lock size={16} /></span>
          <span className="flex-1">Khóa màn hình</span>
        </button>
        <p className="px-2.5 pt-2 pb-1 text-[11px] text-[#86868B]">
          Giữ {mac ? '⌘ ⌥' : 'Ctrl Alt'} và bấm phím. Buông ra là đóng. {mac ? '⌘' : 'Ctrl'} \ để ẩn / hiện menu.
        </p>
      </div>
    </div>
  );
}
