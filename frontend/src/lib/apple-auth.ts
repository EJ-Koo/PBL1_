import * as Crypto from 'expo-crypto';

import { API_BASE_URL } from './api-config';
import { apiFetch, authSession, emailFromIdToken } from './auth-session';
import type { UserSession } from './session-core';
import { appleOAuthStorage } from './session-storage';

const flowLifetime = 15 * 60 * 1000;
export const appleAuthError = 'Apple 로그인을 완료하지 못했어요. 다시 시도해주세요.';
let exchanging = false;

type PendingFlow = { state: string; verifier: string; expiresAt: number };

export async function randomAppleToken() {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function requestApple(path: string, payload: object) {
  const response = await apiFetch(`${API_BASE_URL}/auth/apple${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {
    throw new Error('로그인 서버에 연결하지 못했어요. 네트워크를 확인해주세요.');
  });
  const data = await response.json().catch(() => null);
  if (response.status === 404) throw new Error('Apple 로그인이 아직 연결되지 않았어요.');
  if (response.status === 429) throw new Error('로그인 요청이 많아요. 잠시 후 다시 시도해주세요.');
  if (!response.ok || !data) {
    throw new Error(typeof data?.detail === 'string' && /[가-힣]/.test(data.detail) ? data.detail : appleAuthError);
  }
  return data;
}

async function establishAppleSession(data: Omit<UserSession, 'email'>, revision: number) {
  if (authSession.getRevision() !== revision || authSession.getSnapshot().session) {
    throw new Error('로그인 상태가 바뀌었어요. 현재 계정을 확인해주세요.');
  }
  if (!data.access_token || !data.refresh_token || !data.user_id) throw new Error(appleAuthError);
  await authSession.establish({ ...data, email: emailFromIdToken(data.access_token) });
}

export async function loginWithApple(idToken: string, nonce: string, revision: number) {
  const data = await requestApple('', { id_token: idToken, nonce });
  await establishAppleSession(data, revision);
}

export async function startAppleOAuth(platform: 'web' | 'android') {
  const revision = authSession.getRevision();
  const [state, verifier] = await Promise.all([randomAppleToken(), randomAppleToken()]);
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const data = await requestApple('/start', {
    platform,
    state,
    code_challenge: digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  });
  if (typeof data.authorization_url !== 'string' || typeof data.redirect_uri !== 'string') {
    throw new Error(appleAuthError);
  }
  if (platform === 'web' && new URL(data.redirect_uri).origin !== window.location.origin) {
    throw new Error('star2day.com에서 Apple 로그인을 시작해주세요.');
  }
  if (authSession.getRevision() !== revision || authSession.getSnapshot().session) {
    throw new Error('로그인 상태가 바뀌었어요. 현재 계정을 확인해주세요.');
  }

  const pending: PendingFlow = { state, verifier, expiresAt: Date.now() + flowLifetime };
  await appleOAuthStorage.setItem(JSON.stringify(pending));
  return { authorizationUrl: data.authorization_url, redirectUri: data.redirect_uri };
}

export async function completeAppleOAuth(state?: string, code?: string, error?: string, errorCode?: string) {
  if (exchanging) return false;
  exchanging = true;
  try {
    const revision = authSession.getRevision();
    const raw = await appleOAuthStorage.getItem();
    const pending: PendingFlow | null = raw ? JSON.parse(raw) : null;
    if (!state || !pending || pending.state !== state || pending.expiresAt <= Date.now()) {
      throw new Error('Apple 로그인 요청이 만료됐거나 일치하지 않아요. 다시 시작해주세요.');
    }
    await appleOAuthStorage.removeItem();

    if (error === 'access_denied' && !errorCode) return false;
    if (!code || error) throw new Error(appleAuthError);
    const data = await requestApple('/exchange', { code, code_verifier: pending.verifier });
    await establishAppleSession(data, revision);
    return true;
  } finally {
    exchanging = false;
  }
}
