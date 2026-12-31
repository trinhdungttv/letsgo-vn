// CHỦ ĐỀ GIAO DIỆN — chép từ tony-study (src/lib/theme.ts) để 2 app đổi sáng / tối y hệt nhau:
// 5 chủ đề, tự đổi theo giờ (06:00 / 18:00) hoặc theo máy, nút Mặt trời / Mặt trăng đổi tạm. Lưu trên từng máy (localStorage).
// Bảng màu của từng chủ đề nằm ở scripts/postcss-theme.js — thêm chủ đề thì sửa cả 2 nơi.

export type ThemeBase = 'light' | 'dark';
export type ThemeId = 'light' | 'paper' | 'sand' | 'dusk' | 'dark';

export interface ThemeSwatch {
  page: string;
  card: string;
  text: string;
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  /** 1 câu ngắn dưới ô xem trước trong Cài đặt → Giao diện. */
  desc: string;
  base: ThemeBase;
  /** Màu ô xem trước — lấy từ themes.css / design-tokens.css (chữ đã ghép độ mờ lên nền thẻ). Đổi màu ở CSS thì sửa cả đây. */
  swatch: ThemeSwatch;
}

/** 5 chủ đề xếp từ sáng nhất tới tối nhất. */
export const THEMES: readonly ThemeDef[] = [
  {
    id: 'light', name: 'Ban ngày', base: 'light', desc: 'Trắng, như trước nay. Phòng sáng, ngoài trời',
    swatch: { page: '#F5F5F7', card: '#FFFFFF', text: '#1D1D1F' },
  },
  {
    id: 'paper', name: 'Đọc sách', base: 'light', desc: 'Kem ấm, mực xanh. Đọc và viết lâu',
    swatch: { page: '#F5EEE5', card: '#FCF9F4', text: '#2F2A24' },
  },
  {
    id: 'sand', name: 'Trung tính', base: 'light', desc: 'Xám ấm, không chói. Ánh sáng vừa',
    swatch: { page: '#DAD7D4', card: '#E9E6E4', text: '#262523' },
  },
  {
    id: 'dusk', name: 'Chiều tối', base: 'dark', desc: 'Xám xanh lặng. Đèn phòng, làm việc lâu',
    swatch: { page: '#212830', card: '#2A313C', text: '#DBE1E9' },
  },
  {
    id: 'dark', name: 'Ban đêm', base: 'dark', desc: 'Than chì, chữ trắng ngà. Phòng tối',
    swatch: { page: '#191919', card: '#232323', text: '#E9E7E3' },
  },
];

const KEY = 'lgvn_theme';
const LAST_KEY: Record<ThemeBase, string> = { light: 'lgvn_theme_light', dark: 'lgvn_theme_dark' };
const AUTO_KEY = 'lgvn_theme_auto';
const TEMP_KEY = 'lgvn_theme_tmp';
/** Mặc định khi tự đổi theo giờ: ban ngày từ 06:00, ban đêm từ 18:00 (= 360 / 1080 phút, script lúc mở app dùng cùng số). */
const DAY_AT = '06:00';
const NIGHT_AT = '18:00';
const DAY_MIN = 360;
const NIGHT_MIN = 1080;
/** Đổi tạm lúc đang theo máy: tối đa 12 giờ. */
const TEMP_MAX_MS = 12 * 60 * 60 * 1000;

export function themeDef(id: unknown): ThemeDef | undefined {
  return THEMES.find((t) => t.id === id);
}

export function isDarkTheme(id: unknown): boolean {
  return themeDef(id)?.base === 'dark';
}

/** Độ sáng tương đối (WCAG) của màu #RRGGBB. */
function luminance(hex: string): number {
  const v = parseInt(hex.slice(1), 16);
  const c = [v >> 16, (v >> 8) & 255, v & 255].map((x) => {
    const s = x / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** `to` sáng hơn `from` → nút hiện Mặt trời, ngược lại Mặt trăng. Khác nền thì theo nền; cùng nền so độ sáng nền trang. */
export function goesLighter(from: ThemeId, to: ThemeId): boolean {
  const a = themeDef(from), b = themeDef(to);
  if (!a || !b) return false;
  if (a.base !== b.base) return b.base === 'light';
  return luminance(b.swatch.page) > luminance(a.swatch.page);
}

/** Chủ đề cố định đã chọn trên máy này; chưa chọn bao giờ thì theo máy (tối / sáng) như trước. */
export function getTheme(): ThemeId {
  try {
    const t = themeDef(localStorage.getItem(KEY));
    if (t) return t.id;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'dark';
  }
}

export function saveTheme(id: ThemeId): void {
  const t = themeDef(id);
  if (!t) return;
  try {
    localStorage.setItem(KEY, t.id);
    localStorage.setItem(LAST_KEY[t.base], t.id);
  } catch { /* chế độ riêng tư: chỉ đổi trong lần mở này */ }
}

/** html2canvas `onclone`: chụp giấy tờ ra ảnh / PDF luôn theo nền sáng dù app đang tối. */
export function forceLightClone(doc: Document): void {
  doc.documentElement.classList.remove('dark');
  doc.documentElement.removeAttribute('data-theme');
}

export const isPublicHash = (hash: string): boolean => /^#\/(p|ks|apply)\//.test(hash);

/** Đặt chủ đề lên <html>: lớp .dark cho chủ đề nền tối + data-theme cho bảng màu riêng. */
export function applyTheme(id: ThemeId): void {
  const t = themeDef(id) ?? THEMES[0];
  const el = document.documentElement;
  // Link gửi người ngoài (báo giá, khảo sát, ứng tuyển) luôn nền sáng như trước
  const shown = isPublicHash(window.location?.hash ?? '') ? THEMES[0] : t;
  el.classList.toggle('dark', shown.base === 'dark');
  el.setAttribute('data-theme', shown.id);
  document.querySelector?.('meta[name="theme-color"]')?.setAttribute('content', shown.base === 'dark' ? shown.swatch.page : '#0c2340');
}

/** Chủ đề nền `base` dùng gần nhất; chưa có thì Sáng / Tối. */
function lastOf(base: ThemeBase): ThemeId {
  try {
    const t = themeDef(localStorage.getItem(LAST_KEY[base]));
    if (t && t.base === base) return t.id;
  } catch { /* chưa có localStorage */ }
  return base;
}

/** Nút Mặt trời / Mặt trăng lúc tắt tự đổi: đang nền tối → chủ đề sáng dùng gần nhất (chưa có thì Sáng), và ngược lại. */
export function pairedTheme(id: unknown): ThemeId {
  return lastOf(isDarkTheme(id) ? 'light' : 'dark');
}

// ---------- Tự đổi ngày / đêm ----------

export type AutoMode = 'off' | 'time' | 'system';
export type DayPart = 'day' | 'night';

export interface ThemeAuto {
  mode: AutoMode;
  /** Chủ đề ban ngày / ban đêm — chọn trong mọi chủ đề. */
  day: ThemeId;
  night: ThemeId;
  /** 'HH:MM' giờ trên máy: lúc bắt đầu ban ngày / ban đêm (chỉ dùng khi mode = 'time'). */
  dayAt: string;
  nightAt: string;
}

/** Đổi tạm: hiện `t` tới khi sang buổi khác buổi `at` (lúc bấm) hoặc quá `until` (ms). */
export interface ThemeTemp {
  t: ThemeId;
  at: DayPart;
  until: number;
}

/** Mọi thứ màn hình cần biết về chủ đề lúc này. */
export interface ThemeNow {
  /** Chủ đề đang hiện. */
  theme: ThemeId;
  auto: ThemeAuto;
  /** Buổi hiện tại theo lịch tự đổi (tắt tự đổi thì bỏ qua). */
  part: DayPart;
  /** Đang đổi tạm (cái hết hạn đã bỏ). */
  temp: ThemeTemp | null;
  /** Lần tự đổi kế tiếp khi theo giờ (ms); theo máy / tắt = null. */
  next: number | null;
}

/** 'HH:MM' → số phút trong ngày; sai dạng → null. Script lúc mở app đọc y hệt. */
export function minutesOf(hhmm: unknown): number | null {
  const m = typeof hhmm === 'string' ? /^(\d\d):(\d\d)$/.exec(hhmm) : null;
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Cài đặt tự đổi trên máy này. Chưa bật bao giờ: tắt, chủ đề 2 buổi = chủ đề sáng / tối dùng gần nhất. */
export function getAuto(): ThemeAuto {
  let r: Record<string, unknown> = {};
  try {
    const raw = localStorage.getItem(AUTO_KEY);
    // Chưa chọn gì trên máy này → tự đổi theo giờ (yêu cầu: app tự sáng ban ngày, tối ban đêm)
    if (raw == null) r = { mode: 'time', day: 'light', night: 'dark' };
    const v: unknown = JSON.parse(raw || 'null');
    if (v && typeof v === 'object') r = v as Record<string, unknown>;
  } catch { /* hỏng / chưa có localStorage → mặc định */ }
  const day = themeDef(r.day)?.id;
  const night = themeDef(r.night)?.id;
  const m = r.mode;
  return {
    // Chủ đề 1 buổi hỏng thì coi như tắt (script lúc mở app cũng vậy) — bật lại là có chủ đề mặc định
    mode: (m === 'time' || m === 'system') && day && night ? m : 'off',
    day: day ?? lastOf('light'),
    night: night ?? lastOf('dark'),
    dayAt: minutesOf(r.dayAt) == null ? DAY_AT : String(r.dayAt),
    nightAt: minutesOf(r.nightAt) == null ? NIGHT_AT : String(r.nightAt),
  };
}

function saveAuto(a: ThemeAuto): void {
  try {
    localStorage.setItem(AUTO_KEY, JSON.stringify({ mode: a.mode, day: a.day, night: a.night, dayAt: a.dayAt, nightAt: a.nightAt }));
  } catch { /* chế độ riêng tư */ }
}

function getTemp(): ThemeTemp | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TEMP_KEY) || 'null');
    if (v && typeof v === 'object') {
      const { t, at, until } = v as Record<string, unknown>;
      const def = themeDef(t);
      if (def && (at === 'day' || at === 'night') && typeof until === 'number') return { t: def.id, at, until };
    }
  } catch { /* hỏng → coi như không đổi tạm */ }
  return null;
}

function saveTemp(o: ThemeTemp | null): void {
  try {
    if (o) localStorage.setItem(TEMP_KEY, JSON.stringify({ t: o.t, at: o.at, until: o.until }));
    else localStorage.removeItem(TEMP_KEY);
  } catch { /* chế độ riêng tư */ }
}

/** Buổi lúc `now`. Theo máy: máy đang Tối là đêm. Theo giờ: từ dayAt tới trước nightAt là ngày (lịch qua nửa đêm vẫn đúng). */
export function dayPart(a: ThemeAuto, now: Date, sysDark: boolean): DayPart {
  if (a.mode === 'system') return sysDark ? 'night' : 'day';
  const d = minutesOf(a.dayAt) ?? DAY_MIN;
  const n = minutesOf(a.nightAt) ?? NIGHT_MIN;
  if (d === n) return 'day'; // 2 giờ trùng nhau: luôn ban ngày (Cài đặt có báo)
  const m = now.getHours() * 60 + now.getMinutes();
  return (d < n ? m >= d && m < n : m >= d || m < n) ? 'day' : 'night';
}

/** Lần tự đổi kế tiếp sau `now` (ms) — chỉ khi theo giờ. */
export function nextSwitchAt(a: ThemeAuto, now: Date): number | null {
  if (a.mode !== 'time') return null;
  const d = minutesOf(a.dayAt) ?? DAY_MIN;
  const n = minutesOf(a.nightAt) ?? NIGHT_MIN;
  if (d === n) return null;
  let best = Infinity;
  for (const min of [d, n]) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(min / 60), min % 60);
    if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1);
    best = Math.min(best, t.getTime());
  }
  return best;
}

function prefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** Đọc cài đặt trên máy này + giờ + chế độ của máy → chủ đề phải hiện lúc `now`. */
export function readThemeNow(now: Date = new Date()): ThemeNow {
  const auto = getAuto();
  const part = dayPart(auto, now, prefersDark());
  let temp = getTemp();
  if (temp && (auto.mode === 'off' || temp.at !== part || now.getTime() >= temp.until)) temp = null;
  const theme = auto.mode === 'off' ? getTheme() : temp ? temp.t : auto[part];
  return { theme, auto, part, temp, next: nextSwitchAt(auto, now) };
}

/** Nút Mặt trời / Mặt trăng sẽ đổi sang chủ đề nào. Đang tự đổi: chủ đề buổi kia (2 buổi cùng 1 chủ đề thì như lúc tắt). */
export function toggleTarget(s: ThemeNow): ThemeId {
  const { theme, auto } = s;
  if (auto.mode === 'off') return pairedTheme(theme);
  if (auto.day === auto.night) return theme === auto.day ? pairedTheme(theme) : auto.day;
  if (theme === auto.day) return auto.night;
  if (theme === auto.night) return auto.day;
  return auto[s.part];
}

/** Chữ khi rê chuột lên nút Mặt trời / Mặt trăng ở menu trái. */
export function toggleHint(s: ThemeNow): string {
  const to = toggleTarget(s);
  const name = themeDef(to)?.name ?? '';
  if (s.auto.mode === 'off') return `Đổi sang giao diện ${name} (chọn chủ đề ở Cài đặt → Giao diện)`;
  if (to === s.auto[s.part]) return `Về giao diện ${name} theo lịch ngày / đêm`;
  return `Đổi tạm sang giao diện ${name} tới lần tự đổi kế tiếp (Cài đặt → Giao diện)`;
}

/** Chọn 1 chủ đề cố định (đang tự đổi thì tắt). */
export function chooseTheme(id: ThemeId): void {
  if (!themeDef(id)) return;
  saveTheme(id);
  const a = getAuto();
  if (a.mode !== 'off') saveAuto({ ...a, mode: 'off' });
  saveTemp(null);
  syncTheme();
}

/** Lưu cài đặt tự đổi. Tắt = giữ chủ đề đang hiện làm chủ đề cố định (không nhảy màu). Đổi cách / giờ = bỏ đổi tạm.
 *  Đổi chủ đề của buổi đang được đổi tạm sang = đổi tạm theo chủ đề mới. */
export function setThemeAuto(next: ThemeAuto): void {
  const cur = readThemeNow();
  const a = cur.auto;
  if (next.mode === 'off' && a.mode !== 'off') saveTheme(cur.theme);
  saveAuto(next);
  let tmp = cur.temp;
  if (tmp && (next.mode !== a.mode || next.dayAt !== a.dayAt || next.nightAt !== a.nightAt)) tmp = null;
  if (tmp) {
    const other: DayPart = tmp.at === 'day' ? 'night' : 'day';
    const t = tmp.t === a[other] ? next[other] : tmp.t;
    tmp = t === next[tmp.at] ? null : { ...tmp, t };
  }
  saveTemp(tmp);
  syncTheme();
}

/** Bấm nút Mặt trời / Mặt trăng. Tắt tự đổi: đổi hẳn. Đang tự đổi: đổi tạm sang buổi kia; bấm lần nữa = về theo lịch. */
export function toggleThemeNow(): void {
  const now = new Date();
  const s = readThemeNow(now);
  const to = toggleTarget(s);
  if (s.auto.mode === 'off') saveTheme(to);
  else if (to === s.auto[s.part]) saveTemp(null);
  else saveTemp({ t: to, at: s.part, until: s.next ?? now.getTime() + TEMP_MAX_MS });
  syncTheme();
}

/** Bỏ đổi tạm, về theo lịch ngày / đêm. */
export function clearThemeTemp(): void {
  saveTemp(null);
  syncTheme();
}

// ---------- Nguồn chung cho cả app (useSyncExternalStore) ----------

/** Lúc vẽ trên máy chủ + lần vẽ đầu khi hydrate (chưa đọc được máy): coi như Tối như trước, ngay sau đó đổi đúng. */
export const SERVER_THEME_NOW: ThemeNow = {
  theme: 'dark',
  auto: { mode: 'off', day: 'light', night: 'dark', dayAt: DAY_AT, nightAt: NIGHT_AT },
  part: 'day',
  temp: null,
  next: null,
};

let snap: ThemeNow | null = null;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let unlisten: (() => void) | null = null;

export function themeSnapshot(): ThemeNow {
  if (!snap) snap = readThemeNow();
  return snap;
}

/** Đọc lại → áp lên <html> → báo mọi nơi đang xem → hẹn giờ lần đổi kế tiếp (chỉ khi app đang mở, có nơi đang xem). */
export function syncTheme(): void {
  const s = readThemeNow();
  if (s.auto.mode !== 'off') saveTheme(s.theme);
  if (!s.temp) saveTemp(null); // đổi tạm đã hết hạn
  applyTheme(s.theme);
  if (!snap || JSON.stringify(snap) !== JSON.stringify(s)) {
    snap = s;
    subs.forEach((f) => f());
  }
  if (subs.size) plan(s);
}

function plan(s: ThemeNow): void {
  clearTimeout(timer);
  timer = undefined;
  const at = Math.min(s.next ?? Infinity, s.temp?.until ?? Infinity);
  if (at === Infinity) return;
  // +1 giây cho chắc đã sang phút mới; setTimeout chờ tối đa ~24,8 ngày
  timer = setTimeout(syncTheme, Math.min(Math.max(at - Date.now(), 0) + 1000, 2 ** 31 - 1));
}

export function subscribeTheme(cb: () => void): () => void {
  subs.add(cb);
  if (!unlisten) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => syncTheme();
    // Máy ngủ / tab chạy nền thì hẹn giờ có thể trễ → quay lại là tính lại ngay
    const onVisible = () => { if (document.visibilityState === 'visible') syncTheme(); };
    const onStorage = (e: StorageEvent) => { if (e.key == null || e.key.startsWith(KEY)) syncTheme(); };
    mq.addEventListener('change', onChange);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('hashchange', onChange);
    unlisten = () => {
      mq.removeEventListener('change', onChange);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hashchange', onChange);
    };
    syncTheme();
  }
  return () => {
    subs.delete(cb);
    if (subs.size || !unlisten) return;
    unlisten();
    unlisten = null;
    clearTimeout(timer);
    timer = undefined;
  };
}
