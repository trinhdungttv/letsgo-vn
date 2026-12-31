import { describe, expect, it } from 'vitest';
import { holdsModuleKeys, keyCapOf, MODULE_KEY_CAPS, LOCK_KEY_CAP } from './moduleKeys';

const mods = (o = {}) => ({ metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, ...o });

describe('phím tắt chuyển mục', () => {
  it('Mac cần ⌘ + ⌥, máy khác cần Ctrl + Alt', () => {
    expect(holdsModuleKeys(mods({ metaKey: true, altKey: true }), true)).toBe(true);
    expect(holdsModuleKeys(mods({ ctrlKey: true, altKey: true }), false)).toBe(true);
    expect(holdsModuleKeys(mods({ metaKey: true, altKey: true }), false)).toBe(false);
    expect(holdsModuleKeys(mods({ metaKey: true }), true)).toBe(false);
    expect(holdsModuleKeys(mods({ metaKey: true, altKey: true, shiftKey: true }), true)).toBe(false);
    expect(holdsModuleKeys(mods({ metaKey: true, altKey: true, ctrlKey: true }), true)).toBe(false);
  });

  it('đọc phím theo vị trí', () => {
    expect(keyCapOf('Digit1')).toBe('1');
    expect(keyCapOf('Numpad0')).toBe('0');
    expect(keyCapOf('Minus')).toBe('-');
    expect(keyCapOf('KeyL')).toBe(LOCK_KEY_CAP);
    expect(keyCapOf('Enter')).toBeNull();
  });

  it('phím khóa không trùng phím chọn mục', () => {
    expect(MODULE_KEY_CAPS as readonly string[]).not.toContain(LOCK_KEY_CAP);
  });
});
