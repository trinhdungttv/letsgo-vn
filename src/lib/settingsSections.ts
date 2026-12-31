// Các mục trong trang Cài đặt (#/settings/<mục>).

export type SettingsSection = 'appearance' | 'menu' | 'accounts' | 'matrix' | 'requests' | 'branding' | 'storage' | 'history';

export const SETTINGS_SECTIONS: SettingsSection[] = ['appearance', 'menu', 'accounts', 'matrix', 'requests', 'branding', 'storage', 'history'];

/** Trang riêng ngày trước nay nằm trong Cài đặt — link / trang đã nhớ cũ mở đúng mục tương ứng. */
export const LEGACY_SETTINGS_PAGES: Record<string, SettingsSection> = {
  'admin-settings': 'matrix',
  users: 'accounts',
  history: 'history',
};

export function sectionFromHash(hash: string): SettingsSection {
  const [page, sub] = hash.replace('#/', '').split('/');
  return page === 'settings' && (SETTINGS_SECTIONS as string[]).includes(sub) ? (sub as SettingsSection) : 'appearance';
}
