// Cài đặt: gom những gì "thiết lập 1 lần" — giao diện, menu, tài khoản & phân quyền, hệ thống, an toàn dữ liệu.
// Ai cũng mở được; từng mục tự ẩn theo quyền.
import { useEffect, useState } from 'react';
import { Eye, EyeOff, History as HistoryIcon, Image, Inbox, Menu, Palette, Shield, Users, HardDrive } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { ThemeSettings } from '../components/ThemeControl';
import { CARD } from '../components/workspace/wsTheme';
import { useAuth, canAccess } from '../lib/auth';
import { MAIN_ITEMS, MORE_ITEMS, OFFICE_MENU_ITEM, useHiddenPages } from '../lib/menuItems';
import { sectionFromHash, type SettingsSection } from '../lib/settingsSections';
import { OFFICE_MODULE_ENABLED, OFFICE_NAV } from '../modules/office-rental/pages';
import AdminPage from './AdminPage';
import History, { type HistoryTab } from './History';

interface SettingsProps {
  toast: (msg: string) => void;
  onReload: () => void;
  historyTab: HistoryTab | null;
  onHistoryTabConsumed: () => void;
}

interface Entry { id: SettingsSection; label: string; icon: React.ReactNode }

function MenuSettings() {
  const { user, rolePermissions } = useAuth();
  const role = user?.role || 'kinhdoanh';
  const { hidden, toggleHidden } = useHiddenPages(user?.username);
  const items = [
    ...[...MAIN_ITEMS, ...MORE_ITEMS].filter(i => canAccess(role, i.page, rolePermissions)),
    ...(OFFICE_MODULE_ENABLED && OFFICE_NAV.some(i => canAccess(role, i.page, rolePermissions)) ? [OFFICE_MENU_ITEM] : []),
  ];
  return (
    <>
      <PageHeader title="Menu bên trái" subtitle="Ẩn / hiện các mục trên máy tính, lưu riêng trên máy này" />
      <div className="flex-1 overflow-y-auto p-3 md:p-5">
        <div className={`${CARD} max-w-md overflow-hidden`}>
          {items.map((item, i) => {
            const off = hidden.includes(item.page);
            return (
              <button key={item.page} type="button" onClick={() => toggleHidden(item.page)} aria-pressed={!off}
                className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[13px] hover:bg-black/[0.03] ${i ? 'border-t border-black/[0.06]' : ''} ${off ? 'text-[#AEAEB2]' : 'text-[#1D1D1F]'}`}>
                <span className={off ? 'text-[#AEAEB2]' : 'text-[#86868B]'}>{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {off ? <EyeOff size={15} /> : <Eye size={15} className="text-[#0071E3]" />}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

export default function Settings({ toast, onReload, historyTab, onHistoryTabConsumed }: SettingsProps) {
  const { user, rolePermissions } = useAuth();
  const role = user?.role || 'kinhdoanh';
  const [section, setSection] = useState<SettingsSection>(() => sectionFromHash(window.location.hash));

  useEffect(() => {
    const sync = () => {
      if (window.location.hash.startsWith('#/settings')) setSection(sectionFromHash(window.location.hash));
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync); };
  }, []);

  // Popup cảnh báo dữ liệu bấm "Xem & khôi phục" khi đang ở sẵn trong Cài đặt
  useEffect(() => { if (historyTab) setSection('history'); }, [historyTab]);

  const admin = canAccess(role, 'admin-settings', rolePermissions);
  const allGroups: { title: string; entries: Entry[] }[] = [
    { title: 'Cá nhân', entries: [
      { id: 'appearance', label: 'Giao diện', icon: <Palette size={15} /> },
      { id: 'menu', label: 'Menu bên trái', icon: <Menu size={15} /> },
    ] },
    { title: 'Tài khoản & phân quyền', entries: [
      ...(admin || canAccess(role, 'users', rolePermissions) ? [{ id: 'accounts' as const, label: 'Tài khoản', icon: <Users size={15} /> }] : []),
      ...(admin ? [
        { id: 'matrix' as const, label: 'Phân quyền', icon: <Shield size={15} /> },
        { id: 'requests' as const, label: 'Yêu cầu quyền', icon: <Inbox size={15} /> },
      ] : []),
    ] },
    { title: 'Hệ thống', entries: admin ? [
      { id: 'branding', label: 'Logo App', icon: <Image size={15} /> },
      { id: 'storage', label: 'Ảnh & lưu trữ', icon: <HardDrive size={15} /> },
    ] : [] },
    { title: 'Dữ liệu', entries: canAccess(role, 'history', rolePermissions) ? [
      { id: 'history', label: 'Lịch sử & an toàn', icon: <HistoryIcon size={15} /> },
    ] : [] },
  ];
  const groups = allGroups.filter(g => g.entries.length > 0);

  // Link tới mục không có quyền → về Giao diện
  const active: SettingsSection = groups.some(g => g.entries.some(e => e.id === section)) ? section : 'appearance';
  // Menu bên trái chỉ có trên máy tính
  const mobileHidden = (id: SettingsSection) => (id === 'menu' ? 'hidden md:flex' : 'flex');

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
      <nav aria-label="Cài đặt" className="shrink-0 flex md:flex-col gap-1 md:gap-0 overflow-x-auto md:overflow-y-auto no-scrollbar bg-white/70 border-b md:border-b-0 md:border-r border-black/[0.06] px-2 py-2 md:w-[196px]">
        {groups.map(g => (
          <div key={g.title} className="contents">
            <div className="hidden md:block px-2.5 pt-3 pb-1 text-[11px] font-semibold text-[#86868B]">{g.title}</div>
            {g.entries.map(e => (
              <button key={e.id} type="button" aria-current={active === e.id ? 'page' : undefined}
                onClick={() => { setSection(e.id); window.location.hash = `#/settings/${e.id}`; }}
                className={`${mobileHidden(e.id)} shrink-0 items-center gap-2 h-8 px-2.5 rounded-[8px] text-[13px] text-[#1D1D1F] whitespace-nowrap ${active === e.id ? 'bg-black/[0.06] font-medium' : 'hover:bg-black/[0.04]'}`}>
                <span className={active === e.id ? 'text-[#0071E3]' : 'text-[#86868B]'}>{e.icon}</span>
                {e.label}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {active === 'appearance' && (
          <>
            <PageHeader title="Giao diện" subtitle="Sáng / tối và lịch tự đổi ngày đêm" />
            <div className="flex-1 overflow-y-auto p-3 md:p-5">
              <div className={`${CARD} max-w-md p-4`}><ThemeSettings /></div>
            </div>
          </>
        )}
        {active === 'menu' && <MenuSettings />}
        {(active === 'accounts' || active === 'matrix' || active === 'requests' || active === 'branding' || active === 'storage') && (
          <AdminPage section={active} toast={toast} />
        )}
        {active === 'history' && <History toast={toast} onReload={onReload} initialTab={historyTab} onInitialTabConsumed={onHistoryTabConsumed} />}
      </div>
    </div>
  );
}
