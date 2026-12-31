import { useState, useEffect, useRef } from 'react';
import { Building, LogOut, ChevronRight, ChevronsLeft, ChevronsRight, Settings, MoreHorizontal, SlidersHorizontal } from 'lucide-react';
import type { Page } from '../lib/types';
import { useAuth, canAccess } from '../lib/auth';
import { getAppLogoUrl } from '../lib/appSettings';
import { OFFICE_ICON, OFFICE_NAV, OFFICE_MODULE_ENABLED, isOfficePage } from '../modules/office-rental/pages';
import { ICON_TILE } from './workspace/wsTheme';
import { ThemeQuickButton } from './ThemeControl';
import { isMac } from '../lib/moduleKeys';
import { MAIN_ITEMS, MORE_ITEMS, useHiddenPages, type NavItem } from '../lib/menuItems';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
}

// Người chỉ mở được vài trang (vd Ban Điều Hành) thì hiện thẳng hết, không cần "Khác"
const FLAT_LIMIT = MAIN_ITEMS.length;

const IDLE_TIMEOUT = 5_000; // auto-collapse sidebar after 5s of no interaction

// Thanh bên kiểu macOS: nền sáng mờ, hàng bo 8px, mục đang chọn = nền xám nhạt + icon màu nhấn.
const ROW = 'flex items-center gap-2.5 w-full rounded-[8px] text-left transition-colors';
const ROW_ON = 'bg-black/[0.06] font-medium';
const ROW_OFF = 'hover:bg-black/[0.04]';

function NavRow({ label, icon, active, collapsed, title, accent = 'text-[#0071E3]', sub, open, onClick }: {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  collapsed: boolean;
  title?: string;
  /** Màu icon khi đang chọn (Văn phòng Orient dùng cam để tách khỏi mảng lao động) */
  accent?: string;
  /** Hàng con của "Khác" / "Văn phòng Orient" — thụt vào */
  sub?: boolean;
  /** Hàng nhóm: đang mở hay đóng (hiện mũi tên) */
  open?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? (title ?? label) : undefined}
      className={`${ROW} h-8 text-[13px] text-[#1D1D1F] ${active ? ROW_ON : ROW_OFF} ${collapsed ? 'justify-center px-0' : sub ? 'pl-6 pr-2.5' : 'px-2.5'}`}
      aria-expanded={open}
    >
      <span className={`shrink-0 ${active ? accent : 'text-[#86868B]'}`}>{icon}</span>
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && open !== undefined && <ChevronRight size={12} className={`text-[#AEAEB2] transition-transform duration-200 ${open ? 'rotate-90' : ''}`} />}
    </button>
  );
}

export default function Sidebar({ currentPage, onNavigate }: SidebarProps) {
  const { user, logout, rolePermissions } = useAuth();
  const role = user?.role || 'kinhdoanh';
  const activeP = (currentPage === 'client-detail' ? 'clients' : currentPage) as Page;
  const isOfficeActive = isOfficePage(currentPage);
  const [officeOpen, setOfficeOpen] = useState(isOfficeActive);
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const { hidden } = useHiddenPages(user?.username);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    getAppLogoUrl().then(setLogoUrl).catch(() => {});
  }, []);

  const scheduleCollapse = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setCollapsed(true), IDLE_TIMEOUT);
  };

  useEffect(() => {
    scheduleCollapse();
    return () => { if (idleTimer.current) clearTimeout(idleTimer.current); };
  }, []);

  const handleMouseEnter = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    setCollapsed(false);
  };

  const handleMouseLeave = () => {
    scheduleCollapse();
  };

  const toggleCollapsed = () => {
    setCollapsed(c => !c);
    scheduleCollapse();
  };

  // ⌘ \ (Ctrl \) ẩn / hiện menu — chỉ máy tính, điện thoại dùng thanh dưới
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'Backslash' && window.innerWidth >= 768) {
        e.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleNavigate = (page: Page) => {
    onNavigate(page);
    scheduleCollapse();
  };

  const allowed = (items: NavItem[]) => items.filter(item => canAccess(role, item.page, rolePermissions));
  const mainAllowed = allowed(MAIN_ITEMS);
  const moreAllowed = allowed(MORE_ITEMS);
  const flat = mainAllowed.length + moreAllowed.length <= FLAT_LIMIT;
  const shown = (items: NavItem[]) => items.filter(item => !hidden.includes(item.page));
  const mainItems = shown(flat ? [...mainAllowed, ...moreAllowed] : mainAllowed);
  const moreItems = shown(flat ? [] : moreAllowed);
  const navActive = (page: Page) => activeP === page || (currentPage === 'crm-deal' && page === 'crm-dash') || (currentPage === 'crm-board' && page === 'crm-dash');
  const isMoreActive = moreItems.some(item => navActive(item.page));
  const officeItems = OFFICE_MODULE_ENABLED ? OFFICE_NAV.filter(item => canAccess(role, item.page, rolePermissions)) : [];
  const officeHidden = hidden.includes('office');
  // Đi tới một trang trong nhóm (kể cả từ link trong app) thì tự mở nhóm đó
  useEffect(() => { if (isMoreActive) setMoreOpen(true); }, [isMoreActive]);
  useEffect(() => { if (isOfficeActive) setOfficeOpen(true); }, [isOfficeActive]);

  // Chữ cái đầu của tên gọi (từ cuối trong họ tên tiếng Việt) cho ô avatar
  const initial = (user?.full_name || user?.username || '').trim().split(/\s+/).pop()?.charAt(0).toUpperCase() || '?';

  return (
    <aside
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`${collapsed ? 'w-[52px]' : 'w-[220px]'} bg-white/70 backdrop-blur-xl border-r border-black/[0.06] flex-shrink-0 flex flex-col h-screen transition-[width] duration-200 ease-out`}
    >
      <div className={`h-14 shrink-0 flex items-center gap-2.5 ${collapsed ? 'justify-center' : 'px-4'}`}>
        <div className={`w-8 h-8 rounded-[9px] ${logoUrl ? 'bg-white' : ICON_TILE.blue} shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.08)] flex items-center justify-center shrink-0 overflow-hidden`}>
          {logoUrl ? (
            <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
          ) : (
            <span className="text-white font-semibold text-[12px]">LG</span>
          )}
        </div>
        {!collapsed && (
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold text-[#1D1D1F] leading-tight truncate">P. Kinh Doanh</div>
            <div className="text-[11px] text-[#86868B] mt-0.5">Ops v5.0</div>
          </div>
        )}
      </div>

      <div className="px-2 pb-1 shrink-0">
        <button
          onClick={toggleCollapsed}
          title={`${collapsed ? 'Hiện menu' : 'Ẩn menu'} (${isMac() ? '⌘' : 'Ctrl'} \\)`}
          className={`${ROW} h-7 text-[12px] text-[#86868B] hover:text-[#1D1D1F] hover:bg-black/[0.04] ${collapsed ? 'justify-center px-0' : 'px-2.5'}`}
        >
          {collapsed ? <ChevronsRight size={15} /> : <><ChevronsLeft size={15} /><span>Ẩn menu</span></>}
        </button>
      </div>

      <nav className="flex-1 px-2 pb-2 overflow-y-auto no-scrollbar space-y-px">
        {mainItems.map(item => (
          <NavRow
            key={item.page}
            label={item.label}
            icon={item.icon}
            active={navActive(item.page)}
            collapsed={collapsed}
            onClick={() => handleNavigate(item.page)}
          />
        ))}

        {/* Văn phòng Orient — mảng cho thuê văn phòng, tách biệt dữ liệu với cung ứng lao động (chỉ admin).
            Một mục duy nhất; bấm vào mở trang Tổng quan VP và xổ các trang con. */}
        {officeItems.length > 0 && !officeHidden && (
          <>
            <NavRow
              label="Văn phòng Orient"
              icon={<Building size={16} />}
              active={isOfficeActive && (collapsed || !officeOpen)}
              collapsed={collapsed}
              open={officeOpen}
              accent="text-[#FF9500]"
              onClick={() => {
                if (officeOpen && !collapsed) { setOfficeOpen(false); return; }
                setOfficeOpen(true);
                if (!isOfficeActive) handleNavigate(officeItems[0].page);
              }}
            />
            {!collapsed && officeOpen && officeItems.map(item => {
              const Icon = OFFICE_ICON[item.page];
              return (
                <NavRow
                  key={item.page}
                  sub
                  label={item.label}
                  icon={<Icon size={16} />}
                  active={currentPage === item.page}
                  collapsed={collapsed}
                  accent="text-[#FF9500]"
                  onClick={() => handleNavigate(item.page)}
                />
              );
            })}
          </>
        )}

        {moreItems.length > 0 && (
          <>
            <NavRow
              label="Khác"
              icon={<MoreHorizontal size={16} />}
              active={isMoreActive && (collapsed || !moreOpen)}
              collapsed={collapsed}
              open={moreOpen}
              onClick={() => setMoreOpen(o => !o)}
            />
            {!collapsed && moreOpen && moreItems.map(item => (
              <NavRow
                key={item.page}
                sub
                label={item.label}
                icon={item.icon}
                active={navActive(item.page)}
                collapsed={collapsed}
                onClick={() => handleNavigate(item.page)}
              />
            ))}
          </>
        )}

        {!collapsed && (
          <button
            onClick={() => { window.location.hash = '#/settings/menu'; scheduleCollapse(); }}
            className={`${ROW} h-7 px-2.5 text-[12px] text-[#86868B] hover:text-[#1D1D1F] hover:bg-black/[0.04]`}
          >
            <SlidersHorizontal size={14} /> Tuỳ chỉnh menu
          </button>
        )}

      </nav>

      <div className="shrink-0 px-2 py-2 border-t border-black/[0.06]">
        <div className={`flex items-center gap-2.5 py-1.5 ${collapsed ? 'justify-center' : 'px-2'}`}>
          <span
            title={collapsed ? `${user?.full_name ?? ''} · ${user?.role ?? ''}` : undefined}
            className={`w-7 h-7 rounded-full ${ICON_TILE.gray} text-white text-[12px] font-semibold flex items-center justify-center shrink-0`}
          >
            {initial}
          </span>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <div className="text-[12.5px] text-[#1D1D1F] font-medium leading-tight truncate">{user?.full_name}</div>
              <div className="text-[11px] text-[#86868B] truncate">{user?.role}</div>
            </div>
          )}
        </div>
        {/* Cài đặt có biểu tượng riêng ở đáy, kèm nút Mặt trời / Mặt trăng đổi nhanh */}
        <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
          <button
            onClick={() => handleNavigate('settings')}
            title="Cài đặt"
            aria-current={currentPage === 'settings' ? 'page' : undefined}
            className={`${ROW} h-7 text-[12px] ${currentPage === 'settings' ? `${ROW_ON} text-[#1D1D1F]` : 'text-[#86868B] hover:text-[#1D1D1F] hover:bg-black/[0.04]'} ${collapsed ? 'justify-center px-0' : 'flex-1 px-2.5'}`}
          >
            <Settings size={14} className={currentPage === 'settings' ? 'text-[#0071E3]' : ''} /> {!collapsed && 'Cài đặt'}
          </button>
          <ThemeQuickButton />
        </div>
        <button
          onClick={logout}
          title="Đăng xuất"
          className={`${ROW} h-7 text-[12px] text-[#86868B] hover:text-[#D70015] hover:bg-[#FF3B30]/[0.08] ${collapsed ? 'justify-center px-0' : 'px-2.5'}`}
        >
          <LogOut size={14} /> {!collapsed && 'Đăng xuất'}
        </button>
      </div>
    </aside>
  );
}
