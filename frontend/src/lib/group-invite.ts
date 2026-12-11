// Match the group join API's maximum length, including codes from older data.
export const GROUP_INVITE_CODE_MAX_LENGTH = 32;

export function groupInviteCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return code.length <= GROUP_INVITE_CODE_MAX_LENGTH && /^[A-Z0-9]+$/.test(code) ? code : null;
}

export function groupInviteUrl(code: string) {
  return `https://star2day.com/?invite=${encodeURIComponent(code)}`;
}

export function groupInviteHome(code: string | null) {
  return code ? { pathname: '/' as const, params: { tab: 'group', invite: code } } : '/' as const;
}
