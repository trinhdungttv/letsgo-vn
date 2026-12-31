// Giao diện sáng / tối (giống tony-study): nút Mặt trời / Mặt trăng đổi nhanh; chọn chủ đề + lịch tự đổi ở Cài đặt → Giao diện.
import { Check, Moon, Sun } from 'lucide-react';
import { useThemeNow } from '../hooks/useThemeNow';
import {
  chooseTheme, clearThemeTemp, goesLighter, setThemeAuto, themeDef, THEMES, toggleHint, toggleTarget, toggleThemeNow,
  type AutoMode, type DayPart, type ThemeId,
} from '../lib/theme';

const MODES: { id: AutoMode; label: string }[] = [
  { id: 'time', label: 'Theo giờ' },
  { id: 'system', label: 'Theo máy' },
  { id: 'off', label: 'Cố định' },
];

function Swatches({ value, onPick }: { value: ThemeId; onPick: (id: ThemeId) => void }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {THEMES.map(t => (
        <button key={t.id} type="button" onClick={() => onPick(t.id)} title={t.desc} aria-pressed={value === t.id} className="text-center">
          {/* theme-light: ô xem trước giữ đúng màu của nó dù app đang tối */}
          <span className={`theme-light relative flex h-11 items-center justify-center rounded-[10px] border-2 ${value === t.id ? 'border-[#0A84FF]' : 'border-transparent'}`} style={{ background: t.swatch.page }}>
            <span className="flex h-6 w-9 items-center justify-center rounded-[5px] text-[11px] font-semibold shadow-sm" style={{ background: t.swatch.card, color: t.swatch.text }}>
              {value === t.id ? <Check size={13} /> : 'Aa'}
            </span>
          </span>
          <span className="mt-1 block text-[11px] leading-tight text-[#6E6E73]">{t.name}</span>
        </button>
      ))}
    </div>
  );
}

export function ThemeSettings() {
  const { theme, auto, temp } = useThemeNow();
  const on = auto.mode !== 'off';
  const part = (key: DayPart, label: string) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[#1D1D1F]">{label}</span>
        {auto.mode === 'time' && (
          <label className="flex items-center gap-1.5 text-[12px] text-[#86868B]">
            từ
            <input type="time" value={key === 'day' ? auto.dayAt : auto.nightAt}
              onChange={e => e.target.value && setThemeAuto({ ...auto, [key === 'day' ? 'dayAt' : 'nightAt']: e.target.value })}
              className="rounded-md border border-gray-300 bg-white px-1.5 py-1 text-[12px] text-[#1D1D1F]" />
          </label>
        )}
      </div>
      <Swatches value={auto[key]} onPick={id => setThemeAuto({ ...auto, [key]: id })} />
    </div>
  );

  return (
      <div className="space-y-4">
        <div className="flex rounded-[9px] bg-[#F2F2F7] p-0.5">
          {MODES.map(m => (
            <button key={m.id} type="button" onClick={() => setThemeAuto({ ...auto, mode: m.id })}
              className={`flex-1 rounded-[7px] py-1.5 text-[12.5px] font-medium ${auto.mode === m.id ? 'bg-white text-[#1D1D1F] shadow-sm' : 'text-[#6E6E73]'}`}>
              {m.label}
            </button>
          ))}
        </div>
        {on ? <>{part('day', 'Ban ngày')}{part('night', 'Ban đêm')}</> : <Swatches value={theme} onPick={chooseTheme} />}
        {temp && (
          <button type="button" onClick={clearThemeTemp} className="w-full rounded-[9px] bg-[#F2F2F7] py-2 text-[12.5px] font-medium text-[#0071E3]">
            Đang đổi tạm — về theo lịch
          </button>
        )}
        <p className="text-[11.5px] text-[#86868B]">
          {auto.mode === 'time' && auto.dayAt === auto.nightAt ? 'Hai giờ đang trùng nhau nên luôn hiện giao diện ban ngày.' : 'Lựa chọn lưu riêng trên máy này.'}
        </p>
      </div>
  );
}

export function ThemeQuickButton() {
  const now = useThemeNow();
  const to = toggleTarget(now);
  return (
    <button type="button" onClick={toggleThemeNow} title={toggleHint(now)} aria-label={`Đổi sang giao diện ${themeDef(to)?.name ?? ''}`}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[#86868B] hover:bg-black/[0.04] hover:text-[#1D1D1F]">
      {goesLighter(now.theme, to) ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}
