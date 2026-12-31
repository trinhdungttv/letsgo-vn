// Các mục của menu bên trái + lựa chọn ẩn / hiện — dùng chung cho Sidebar và Cài đặt → Menu bên trái.
import { useSyncExternalStore, type ReactNode } from 'react';
import { Home, Gauge, Briefcase, Building2, Building, DollarSign, MapPin, BarChart3, LayoutDashboard, UserCircle2, Package, Network, Landmark, UserPlus } from 'lucide-react';
import type { Page } from './types';

export type NavItem = { page: Page; label: string; icon: ReactNode };

// Mục dùng thường xuyên — luôn hiện
export const MAIN_ITEMS: NavItem[] = [
  { page: 'dashboard',    label: 'Dashboard',   icon: <Home size={16} /> },
  { page: 'workspace',    label: 'Workspace',   icon: <Briefcase size={16} /> },
  { page: 'clients',      label: 'Khách hàng',  icon: <Building2 size={16} /> },
  { page: 'crm-leads',    label: 'CSKH',        icon: <UserCircle2 size={16} /> },
  // Mạng lưới Sale nay là tệp "Sale / CTV" bên trong CSKH (nút chuyển tệp ở đầu trang, chỉ admin)
  { page: 'crm-pipeline', label: 'BD Pipeline', icon: <Network size={16} /> },
  { page: 'market',       label: 'Thị trường',  icon: <MapPin size={16} /> },
  { page: 'branches',     label: 'Chi Nhánh',   icon: <Building size={16} /> },
];

// Mục ít dùng — gom trong "Khác"
export const MORE_ITEMS: NavItem[] = [
  { page: 'overview',  label: 'Tổng quan',     icon: <Gauge size={16} /> },
  { page: 'recruit',   label: 'Tuyển dụng',    icon: <UserPlus size={16} /> },
  { page: 'finance',   label: 'Tài chính',     icon: <DollarSign size={16} /> },
  { page: 'reports',   label: 'Báo cáo',       icon: <BarChart3 size={16} /> },
  { page: 'loans',     label: 'Khoản vay',     icon: <Landmark size={16} /> },
  { page: 'crm-dash',  label: 'Dashboard CRM', icon: <LayoutDashboard size={16} /> },
  { page: 'crm-prods', label: 'Sản phẩm',      icon: <Package size={16} /> },
];

/** Mục gộp Văn phòng Orient (ẩn / hiện cả nhóm). */
export const OFFICE_MENU_ITEM: NavItem = { page: 'office' as Page, label: 'Văn phòng Orient', icon: <Building size={16} /> };

// Mục người dùng tự ẩn khỏi thanh bên — lưu trên máy này, riêng từng tài khoản
const hiddenKey = (username?: string | null) => `lgvn_sidebar_hidden_${username || 'anon'}`;
const subs = new Set<() => void>();
const cache = new Map<string, { raw: string; list: Page[] }>();

/** Trả về cùng 1 mảng khi dữ liệu không đổi (yêu cầu của useSyncExternalStore). */
function readHidden(key: string): Page[] {
  let raw = '[]';
  try { raw = localStorage.getItem(key) || '[]'; } catch { /* ignore */ }
  const hit = cache.get(key);
  if (hit?.raw === raw) return hit.list;
  let list: Page[] = [];
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) list = v;
  } catch { /* hỏng → không ẩn gì */ }
  cache.set(key, { raw, list });
  return list;
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => { subs.delete(cb); };
};

export function useHiddenPages(username?: string | null) {
  const key = hiddenKey(username);
  const hidden = useSyncExternalStore(subscribe, () => readHidden(key));
  const toggleHidden = (page: Page) => {
    const next = hidden.includes(page) ? hidden.filter(p => p !== page) : [...hidden, page];
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ }
    subs.forEach(f => f());
  };
  return { hidden, toggleHidden };
}
