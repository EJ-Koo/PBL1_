// Store only the email, deadlines and any group invitation. Passwords and OTP values stay out of storage.
export const SIGNUP_OTP_KEY = 'star2day.signup-pending.v1';
export const OTP_SECONDS = 600;
export const RESEND_SECONDS = 60;
export type SignupTokens = { access_token: string; refresh_token: string; user_id: string };
export type PendingSignup = { email: string; expiresAt: number; resendAt: number; inviteCode?: string };
export type OtpState = PendingSignup & {
  code: string; phase: 'email' | 'code'; restoring: boolean;
  busy: 'verify' | 'resend' | null; error: string; notice: string; now: number;
};
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };
type Dependencies = {
  storage: Storage; now?: () => number;
  verify(email: string, code: string): Promise<SignupTokens>;
  resend(email: string): Promise<unknown>;
  establish(tokens: SignupTokens, email: string): Promise<void>;
  sessionRevision(): number;
};
export function otpInput(value: string): string { return value.replace(/[^0-9]/g, '').slice(0, 6); }
export function validOtp(value: string): boolean { return /^[0-9]{6}$/.test(value); }
export function validEmail(value: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()); }
export function secondsLeft(deadline: number, now: number): number { return Math.max(0, Math.ceil((deadline - now) / 1000)); }
export function otpClock(seconds: number): string { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }

export function createSignupOtp(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  let state: OtpState = { email: '', expiresAt: 0, resendAt: 0, code: '', phase: 'email', restoring: true, busy: null, error: '', notice: '', now: now() };
  let generation = 0, active = true;
  let writes = Promise.resolve();
  const listeners = new Set<() => void>();
  const patch = (next: Partial<OtpState>) => { state = { ...state, ...next }; listeners.forEach(fn => fn()); };
  const write = (value: PendingSignup | null) => {
    const task = writes.catch(() => {}).then(() => value
      ? deps.storage.setItem(SIGNUP_OTP_KEY, JSON.stringify(value)) : deps.storage.removeItem(SIGNUP_OTP_KEY));
    writes = task; return task;
  };
  const persist = async (value: PendingSignup | null) => {
    try { await write(value); }
    catch { if (active) patch({ notice: '인증 진행 정보를 기기에 저장하지 못했어요. 화면을 닫았다면 로그인 화면의 ‘이메일 인증 계속하기’를 이용해주세요.' }); }
  };
  const current = (ticket: number) => active && ticket === generation;
  const issue = async (email: string, inviteCode?: string) => {
    const time = now();
    const value = { email: email.trim(), expiresAt: time + OTP_SECONDS * 1000, resendAt: time + RESEND_SECONDS * 1000, inviteCode };
    patch({ ...value, phase: 'code', code: '', now: time, error: '', notice: '가입 신청이 가능한 주소라면 인증 메일이 발송돼요. 이미 인증한 계정은 로그인해주세요.' });
    await persist(value);
  };
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    async restore() {
      active = true;
      const ticket = ++generation;
      try {
        await writes.catch(() => {});
        const raw = await deps.storage.getItem(SIGNUP_OTP_KEY);
        if (!current(ticket) || !raw) return;
        const value = JSON.parse(raw) as PendingSignup;
        const time = now();
        if (validEmail(value.email ?? '') && Number.isFinite(value.expiresAt) && Number.isFinite(value.resendAt)
          && value.expiresAt > 0 && value.resendAt >= 0
          && value.expiresAt <= time + OTP_SECONDS * 1000 && value.resendAt <= time + RESEND_SECONDS * 1000) {
          const inviteCode = typeof value.inviteCode === 'string' ? value.inviteCode : undefined;
          patch({ email: value.email, expiresAt: value.expiresAt, resendAt: value.resendAt, inviteCode, phase: 'code', code: '', now: time });
        }
      } catch { if (current(ticket)) patch({ notice: '이전 인증 정보를 불러오지 못했어요. 이메일을 입력해 인증을 계속할 수 있어요.' }); }
      finally { if (current(ticket)) patch({ restoring: false }); }
    },
    stop() { active = false; generation++; },
    tick() { patch({ now: now() }); },
    setCode(value: string) { if (!state.busy) patch({ code: otpInput(value), error: '' }); },
    setEmail(value: string) { if (!state.busy) patch({ email: value, error: '' }); },
    async sent(email: string, inviteCode?: string) { generation++; await issue(email, inviteCode); },
    resume(inviteCode?: string) {
      if (state.busy || state.restoring) return;
      if (!validEmail(state.email)) { patch({ error: '이메일 형식을 확인해주세요.' }); return; }
      patch({ email: state.email.trim(), inviteCode, phase: 'code', code: '', error: '', now: now() });
    },
    async changeEmail() {
      if (state.busy) return;
      generation++;
      patch({ phase: 'email', code: '', expiresAt: 0, resendAt: 0, inviteCode: undefined, error: '', notice: '' });
      await persist(null);
    },
    async verify(): Promise<boolean> {
      if (state.busy || state.restoring || state.phase !== 'code') return false;
      if (!validOtp(state.code)) { patch({ error: '인증번호 6자리를 입력해주세요.' }); return false; }
      if (state.expiresAt && secondsLeft(state.expiresAt, now()) === 0) {
        patch({ error: '인증번호 유효시간이 지났어요. 다시 발송해주세요.', now: now() }); return false;
      }
      const ticket = generation, revision = deps.sessionRevision(), email = state.email, code = state.code;
      patch({ busy: 'verify', error: '' });
      try {
        const tokens = await deps.verify(email, code);
        if (!current(ticket) || revision !== deps.sessionRevision()) return false;
        await deps.establish(tokens, email);
        await persist(null);
        if (current(ticket)) patch({ code: '', notice: '이메일 인증이 완료됐어요.' });
        return true;
      } catch (error) {
        if (current(ticket)) patch({ error: error instanceof Error ? error.message : '인증을 완료하지 못했어요. 다시 시도해주세요.' });
        return false;
      } finally { if (current(ticket)) patch({ busy: null }); }
    },
    async resend(inviteCode = state.inviteCode): Promise<boolean> {
      if (state.busy || state.restoring || state.phase !== 'code') return false;
      const remaining = secondsLeft(state.resendAt, now());
      if (remaining) { patch({ error: `${remaining}초 후에 다시 발송할 수 있어요.`, now: now() }); return false; }
      const ticket = generation, email = state.email;
      patch({ busy: 'resend', error: '' });
      try {
        await deps.resend(email);
        if (!current(ticket)) return false;
        await issue(email, inviteCode);
        return true;
      } catch (error) {
        if (current(ticket)) {
          const retry = Number((error as { retryAfter?: number })?.retryAfter);
          patch({ error: error instanceof Error ? error.message : '재발송하지 못했어요. 연결을 확인해주세요.' });
          if (Number.isFinite(retry) && retry > 0) {
            const value = { email: state.email, expiresAt: state.expiresAt, resendAt: now() + Math.max(RESEND_SECONDS, retry) * 1000, inviteCode };
            patch(value); await persist(value);
          }
        }
        return false;
      } finally { if (current(ticket)) patch({ busy: null }); }
    },
  };
}
