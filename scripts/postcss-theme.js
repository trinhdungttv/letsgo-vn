// Đổi màu cho giao diện tối / kem / xám MÀ KHÔNG phải sửa hàng nghìn class màu viết cứng.
// Chạy sau Tailwind: mỗi màu trong CSS được bọc thành biến, mặc định là chính màu cũ:
//     background-color: rgb(var(--kbffffff, 255 255 255) / 1)
// Giao diện "Ban ngày" không khai biến nào → y hệt trước. Các giao diện khác khai biến theo vai trò (nền / chữ / viền).
// Vùng phải luôn sáng (giấy tờ xuất PDF / ảnh): thêm class "theme-light". Khi in thì tự sáng (khối màu chỉ có @media screen).
// Màu viết trong style={{…}} không qua đây → dùng var(--app-text) / var(--app-card)… (khai ở cuối file này).

// Bảng màu lấy từ tony-study/src/app/themes.css
export const PALETTES = {
  paper: { dark: false, page: '#F5EEE5', card: '#FCF9F4', raised: '#F1E9DE', text: '#2F2A24', text2: '#685E52', text3: '#857A6B', sep: '#E0D7C5' },
  sand:  { dark: false, page: '#DAD7D4', card: '#E9E6E4', raised: '#DEDBD8', text: '#262523', text2: '#514F4A', text3: '#6E6B65', sep: '#C6C3BC' },
  dusk:  { dark: true,  page: '#212830', card: '#2A313C', raised: '#343C48', text: '#DBE1E9', text2: '#B3BCC7', text3: '#9CA6B2', sep: '#3D444D' },
  dark:  { dark: true,  page: '#191919', card: '#232323', raised: '#2E2E2D', text: '#E9E7E3', text2: '#B7B3AD', text3: '#98948E', sep: '#383836' },
};

const hexRgb = (h) => {
  let s = h.slice(1);
  if (s.length <= 4) s = [...s].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

export function oklab([r, g, b]) {
  const [R, G, B] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toSrgb);
}
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

/** Màu thay cho `rgb` ở vai trò role ('b' nền · 't' chữ · 'd' viền) trong bảng màu p; null = giữ nguyên. */
export function themed(rgb, role, p) {
  const [L, a, b] = oklab(rgb);
  const chroma = Math.hypot(a, b);
  const neutral = chroma < (L > 0.85 ? 0.011 : 0.045);
  const [page, card, raised, text, text2, text3, sep] = [p.page, p.card, p.raised, p.text, p.text2, p.text3, p.sep].map(hexRgb);

  if (!p.dark) {
    // Nền kem / xám: chỉ đổi màu trung tính, màu nhấn giữ nguyên
    if (!neutral) return null;
    if (role === 'b') {
      if (L >= 0.995) return card;
      if (L >= 0.955) return page;
      if (L >= 0.91) return raised;
      return L >= 0.78 ? mix(card, text, (1 - L) * 0.9) : null;
    }
    if (role === 't') return L >= 0.93 ? null : L < 0.45 ? text : L < 0.6 ? text2 : L < 0.73 ? text3 : null;
    if (L >= 0.995) return card;
    return L >= 0.78 ? mix(card, text, (1 - L) * 1.2 + 0.03) : null;
  }

  // Sắc thuần cùng tông, độ sáng vừa — để pha nền / viền nhạt trên thẻ tối
  const hue = () => fromOklab([0.68, (a / chroma) * 0.14, (b / chroma) * 0.14]);
  if (role === 'b') {
    if (neutral) {
      if (L >= 0.995) return card;
      if (L >= 0.955) return page;
      if (L >= 0.91) return raised;
      if (L >= 0.78) return mix(card, text, 0.18);
      return L < 0.45 ? mix(card, text, 0.24) : null;
    }
    if (L >= 0.95) return mix(card, hue(), 0.14);
    if (L >= 0.85) return mix(card, hue(), 0.26);
    return null; // nút màu đậm / trung bình giữ nguyên
  }
  if (role === 't') {
    if (neutral) {
      if (L >= 0.93) return null; // chữ trắng trên nút màu
      return L < 0.45 ? text : L < 0.6 ? text2 : L < 0.73 ? text3 : mix(card, text, 0.36);
    }
    return L < 0.74 ? fromOklab([0.76, a, b]) : null;
  }
  if (neutral) {
    if (L >= 0.995) return card;
    if (L >= 0.945) return mix(card, text, 0.09);
    if (L >= 0.89) return sep;
    if (L >= 0.78) return mix(card, text, 0.2);
    return L < 0.45 ? mix(card, text, 0.45) : null;
  }
  return L >= 0.75 ? mix(card, hue(), 0.42) : null;
}

/** Màu trắng / đen trong suốt (bg-white/90, bg-black/[0.05]…). */
function themedAlpha(rgb, alpha, role, p) {
  const [L] = oklab(rgb);
  if (L >= 0.995) return role !== 't' && alpha >= 0.5 ? hexRgb(p.card) : null; // trắng mờ trên nút màu giữ nguyên
  if (L < 0.05) {
    if (role === 't') return hexRgb(p.text);
    return alpha < 0.25 && p.dark ? hexRgb(p.text) : null; // phủ nhạt → phủ sáng; màn che modal giữ đen
  }
  return themed(rgb, role, p);
}

const ROLE = (prop) =>
  /^(background(-color)?|--tw-gradient-(from|via|to|stops))$/.test(prop) ? 'b'
    : /^(color|fill|stroke|caret-color|-webkit-text-fill-color)$/.test(prop) ? 't'
      : /^(border(-(top|right|bottom|left))?(-color)?|outline(-color)?|--tw-ring-color|--tw-ring-offset-color)$/.test(prop) ? 'd'
        : null;

const COLOR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\((\s*\d+)[ ,]+(\d+)[ ,]+(\d+)\s*(?:[,/]\s*(var\([^()]*(?:\([^()]*\))?[^()]*\)|[\d.]+%?)\s*)?\)|\bwhite\b(?!-)|\bblack\b(?!-)/g;

/** Bọc mọi màu trong `value`; ghi các biến đã dùng vào `used`. */
export function wrapValue(value, role, used) {
  return value.replace(COLOR, (m, r, g, b, al) => {
    let rgb;
    let alpha = null; // chuỗi alpha để ghép lại
    if (m[0] === '#') {
      rgb = hexRgb(m);
      const h = m.slice(1);
      if (h.length === 8 || h.length === 4) alpha = String(+(parseInt(h.length === 8 ? h.slice(6) : h[3] + h[3], 16) / 255).toFixed(3));
    } else if (m === 'white') rgb = [255, 255, 255];
    else if (m === 'black') rgb = [0, 0, 0];
    else { rgb = [+r, +g, +b]; alpha = al ?? null; }
    const literal = alpha != null && !alpha.startsWith('var(') ? parseFloat(alpha) / (alpha.endsWith('%') ? 100 : 1) : null;
    const faded = literal != null && literal < 1;
    const name = `--k${role}${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}${faded ? `-${Math.round(literal * 100)}` : ''}`;
    const map = Object.fromEntries(Object.entries(PALETTES).map(([id, p]) => [id, faded ? themedAlpha(rgb, literal, role, p) : themed(rgb, role, p)]));
    if (!Object.values(map).some(Boolean)) return m;
    used.set(name, map);
    return `rgb(var(${name}, ${rgb.join(' ')})${alpha != null ? ` / ${alpha}` : ''})`;
  });
}

// Ghim / nhãn nằm trên nền bản đồ (bản đồ luôn sáng) giữ nguyên
const SKIP_SELECTOR = /\.(lgmap-(pin|label|tooltip|distance|me|my|cluster)|kcs-|lgsrc-)/;

/** Biến màu cho style={{…}} và CSS viết tay. */
const APP_VARS = (p) => `--app-page: ${p.page}; --app-card: ${p.card}; --app-raised: ${p.raised}; --app-text: ${p.text}; --app-text-2: ${p.text2}; --app-sep: ${p.sep};`;
const LIGHT_APP = { page: '#F5F5F7', card: '#FFFFFF', raised: '#F9F9F7', text: '#1D1D1F', text2: '#6E6E73', sep: '#E8E7E2' };

export default function themePlugin() {
  return {
    postcssPlugin: 'lgvn-theme',
    OnceExit(root, { postcss }) {
      // Chỉ bảng CSS chính của app (có lớp utility) — không đụng CSS của thư viện
      let main = false;
      root.walkDecls('--tw-ring-color', () => { main = true; });
      root.walkDecls('--tw-ring-inset', () => { main = true; });
      if (!main) return;

      const used = new Map();
      root.walkDecls((d) => {
        const role = ROLE(d.prop);
        if (!role || d.value.includes('var(--k')) return;
        if (SKIP_SELECTOR.test(d.parent?.selector ?? '')) return;
        d.value = wrapValue(d.value, role, used);
      });

      const names = [...used.keys()].sort();
      let css = `:root { ${APP_VARS(LIGHT_APP)} }\n`;
      for (const [id, p] of Object.entries(PALETTES)) {
        const lines = names.filter((n) => used.get(n)[id]).map((n) => `${n}: ${used.get(n)[id].join(' ')};`);
        css += `@media screen { html[data-theme="${id}"] { color-scheme: ${p.dark ? 'dark' : 'light'}; background-color: ${p.page}; color: ${p.text}; ${APP_VARS(p)} ${lines.join(' ')} } }\n`;
      }
      // Giấy tờ: trả mọi biến về trống → dùng màu gốc
      css += `html .theme-light { color-scheme: light; color: #000; ${APP_VARS(LIGHT_APP)} ${names.map((n) => `${n}: initial;`).join(' ')} }\n`;
      root.append(postcss.parse(css));
    },
  };
}
themePlugin.postcss = true;
