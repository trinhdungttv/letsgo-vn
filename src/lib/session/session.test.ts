import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ensureSession, registerSessionGate, retryWithSession, sessionErrorKind, settleRelogin, SNOOZE_MS, type SessionState } from './relogin';
import { swapToken, withSessionRetry } from './sessionRetry';
import { TOKEN_HEADER } from '../writeGuard';

const RPC = 'https://abc.supabase.co/rest/v1/rpc/quick_notes_rpc';
const EXPIRED = 'Phiên đăng nhập hết hạn, vui lòng đăng nhập lại';
const fail = (message: string, status = 400, code = 'P0001') => new Response(JSON.stringify({ message, code }), { status });
const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('sessionErrorKind', () => {
  it('nhận đúng các câu lỗi của database', () => {
    expect(sessionErrorKind(EXPIRED)).toBe('expired');
    expect(sessionErrorKind('Khong co quyen (yeu cau dang nhap admin)')).toBe('denied');
    expect(sessionErrorKind('new row violates row-level security policy for table "bds_rooms"', '42501')).toBe('denied');
  });
  it('lỗi khác thì bỏ qua', () => {
    expect(sessionErrorKind('Không tìm thấy ghi chú')).toBeNull();
    expect(sessionErrorKind('Tài khoản chỉ có quyền xem module Đi họp')).toBeNull();
    expect(sessionErrorKind('Tài khoản Ban Điều Hành chỉ được xem', '42501')).toBeNull();
  });
});

describe('ensureSession', () => {
  let state: SessionState;
  let open: ReturnType<typeof vi.fn<() => void>>;
  let unregister: () => void;
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.now() + 10 * SNOOZE_MS, toFake: ['Date'] });
    state = 'expired';
    open = vi.fn<() => void>();
    unregister = registerSessionGate({ check: async () => state, open });
  });
  afterEach(() => { unregister(); vi.setSystemTime(Date.now() + 10 * SNOOZE_MS); });

  it('nhiều chỗ cùng hỏi → 1 popup, nhập đúng thì tất cả chạy tiếp', async () => {
    const all = Promise.all([ensureSession({ kind: 'expired' }), ensureSession(), ensureSession({ kind: 'denied' })]);
    await tick();
    expect(open).toHaveBeenCalledTimes(1);
    settleRelogin(true);
    expect(await all).toEqual([true, true, true]);
  });
  it('phiên còn hạn: thiếu quyền thật thì không hiện popup, báo hết phiên thì thử lại', async () => {
    state = 'ok';
    expect(await ensureSession({ kind: 'denied' })).toBe(false);
    expect(await ensureSession({ kind: 'expired' })).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });
  it('mất mạng / chưa chạy migration: chỉ hiện khi server đã nói thẳng là hết phiên', async () => {
    state = 'unknown';
    expect(await ensureSession({ kind: 'denied' })).toBe(false);
    const background = ensureSession();
    const p = ensureSession({ kind: 'expired' }); // đến giữa lúc đang kiểm nền
    await tick();
    expect(open).toHaveBeenCalledTimes(1);
    settleRelogin(true);
    expect(await Promise.all([background, p])).toEqual([true, true]);
  });
  it('"Để sau" → tạm im, người dùng tự bấm thì vẫn hiện, hết giờ thì hiện lại', async () => {
    const first = ensureSession();
    await tick();
    settleRelogin(false);
    expect(await first).toBe(false);
    expect(await ensureSession({ kind: 'expired' })).toBe(false);
    const retry = vi.fn();
    const manual = retryWithSession(EXPIRED, retry);
    await tick();
    expect(open).toHaveBeenCalledTimes(2);
    settleRelogin(false);
    await manual;
    expect(retry).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + SNOOZE_MS + 1);
    void ensureSession();
    await tick();
    expect(open).toHaveBeenCalledTimes(3);
  });
  it('đăng xuất giữa chừng → không treo việc đang chờ', async () => {
    const p = ensureSession();
    await tick();
    unregister();
    expect(await p).toBe(false);
    expect(await ensureSession()).toBe(false);
  });
});

describe('withSessionRetry', () => {
  const init = { method: 'POST', body: JSON.stringify({ p_token: 'cu', p_action: 'save' }) };

  it('hết phiên → chờ đăng nhập lại rồi gửi lại đúng request với token mới', async () => {
    const base = vi.fn<typeof fetch>().mockResolvedValueOnce(fail(EXPIRED)).mockResolvedValueOnce(new Response('{"ok":true}'));
    const res = await withSessionRetry(base, async () => true, () => 'moi')(RPC, init);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse(base.mock.calls[1][1]!.body as string)).toEqual({ p_token: 'moi', p_action: 'save' });
  });
  it('bấm "Để sau" → trả lỗi gốc, thân lỗi vẫn đọc được', async () => {
    const base = vi.fn<typeof fetch>().mockResolvedValue(fail(EXPIRED));
    const res = await withSessionRetry(base, async () => false, () => 'cu')(RPC, init);
    expect(base).toHaveBeenCalledTimes(1);
    expect((await res.json()).message).toBe(EXPIRED);
  });
  it('lỗi khác / thành công / không phải REST → không hỏi phiên', async () => {
    const ensure = vi.fn(async () => true);
    const run = (r: Response, url = RPC) => withSessionRetry(vi.fn<typeof fetch>().mockResolvedValue(r), ensure, () => 'cu')(url, init);
    await run(fail('Không tìm thấy ghi chú'));
    await run(new Response('[]'));
    await run(new Response('hỏng', { status: 500 }));
    await run(fail(EXPIRED), 'https://abc.supabase.co/storage/v1/object/a');
    expect(ensure).not.toHaveBeenCalled();
  });
});

describe('swapToken', () => {
  it('thay header token module tự đặt, giữ header và thân khác', () => {
    const out = swapToken({ headers: { [TOKEN_HEADER]: 'cu', Prefer: 'x' }, body: '[1]' }, 'moi')!;
    const h = new Headers(out.headers);
    expect(h.get(TOKEN_HEADER)).toBe('moi');
    expect(h.get('Prefer')).toBe('x');
    expect(out.body).toBe('[1]');
  });
});
