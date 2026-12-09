import { API_BASE_URL } from './api-config';
import { apiFetch, authSession } from './auth-session';
async function accountRequest(path: string, body: unknown, token?: string, method = 'POST') {
  const currentToken = token ? await authSession.getToken(token) : null;
  const response = await apiFetch(`${API_BASE_URL}/auth/${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(typeof result?.detail === 'string' ? result.detail : '요청을 처리하지 못했어요. 입력 내용과 연결을 확인해주세요.');
  }
}
export const deleteAccount = (token: string, confirmation: string) => accountRequest('account', { confirmation }, token, 'DELETE');
