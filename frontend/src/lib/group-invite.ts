export function groupInviteCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{8}$/.test(code) ? code : null;
}

export function groupInviteUrl(code: string) {
  return `https://star2day.com/?invite=${encodeURIComponent(code)}`;
}

export function groupInviteHome(code: string | null) {
  return code ? { pathname: '/' as const, params: { tab: 'group', invite: code } } : '/' as const;
}
