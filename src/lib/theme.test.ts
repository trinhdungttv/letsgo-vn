import { describe, it, expect, afterEach, vi } from 'vitest';
import { dayPart, getAuto, isPublicHash, readThemeNow, toggleTarget } from './theme';
// @ts-expect-error — file JS dùng lúc build, không có khai báo kiểu
import { wrapValue } from '../../scripts/postcss-theme.js';

const store = (saved: Record<string, string> = {}) => {
  const m = new Map(Object.entries(saved));
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
};
afterEach(() => vi.unstubAllGlobals());

describe('chủ đề sáng / tối', () => {
  it('máy chưa chọn gì: tự đổi theo giờ, ngày từ 06:00, đêm từ 18:00', () => {
    store();
    expect(getAuto()).toEqual({ mode: 'time', day: 'light', night: 'dark', dayAt: '06:00', nightAt: '18:00' });
    expect(readThemeNow(new Date(2026, 11, 31, 17, 59)).theme).toBe('light');
    expect(readThemeNow(new Date(2026, 11, 31, 18, 0)).theme).toBe('dark');
    expect(readThemeNow(new Date(2027, 0, 1, 5, 59)).theme).toBe('dark');
    expect(toggleTarget(readThemeNow(new Date(2026, 11, 31, 20, 0)))).toBe('light');
  });
  it('tắt tự đổi thì theo chủ đề đã chọn; theo máy thì theo chế độ của máy', () => {
    store({ lgvn_theme_auto: JSON.stringify({ mode: 'off' }), lgvn_theme: 'sand' });
    expect(readThemeNow(new Date(2026, 11, 31, 23, 0)).theme).toBe('sand');
    expect(dayPart({ mode: 'system', day: 'light', night: 'dark', dayAt: '06:00', nightAt: '18:00' }, new Date(), true)).toBe('night');
  });
  it('link gửi người ngoài luôn sáng', () => {
    expect(['#/p/abc', '#/ks/x', '#/apply/y'].every(isPublicHash)).toBe(true);
    expect(isPublicHash('#/clients')).toBe(false);
  });
});

describe('đổi màu lúc build', () => {
  const wrap = (v: string, role: string) => {
    const used = new Map<string, Record<string, number[] | null>>();
    return { out: wrapValue(v, role, used) as string, used };
  };
  it('giữ màu gốc làm mặc định, giao diện tối đổi nền trắng và chữ đen', () => {
    const bg = wrap('rgb(255 255 255 / var(--tw-bg-opacity, 1))', 'b');
    expect(bg.out).toBe('rgb(var(--kbffffff, 255 255 255) / var(--tw-bg-opacity, 1))');
    expect(bg.used.get('--kbffffff')!.dark).toEqual([35, 35, 35]);
    expect(wrap('#1D1D1F', 't').used.get('--kt1d1d1f')!.dark).toEqual([233, 231, 227]);
  });
  it('chữ trắng trên nút và màn che đen giữ nguyên', () => {
    expect(wrap('rgb(255 255 255 / var(--tw-text-opacity, 1))', 't').out).toContain('rgb(255 255 255');
    expect(wrap('rgb(0 0 0 / 0.4)', 'b').out).toBe('rgb(0 0 0 / 0.4)');
  });
});
