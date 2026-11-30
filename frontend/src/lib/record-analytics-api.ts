// [2026-11-30] 나의 기록 분석 API 호출. 사용자는 로그인 토큰으로만 정해진다(사용자 ID 를 보내지 않는다).
import AsyncStorage from '@react-native-async-storage/async-storage';

import { API_BASE_URL } from './api-config';
import { apiFetch } from './auth-session';
import type { RecordAnalytics } from './record-analytics';

export async function apiRecordAnalytics(accessToken: string, start: string, end: string, exclude: string[] = [], signal?: AbortSignal): Promise<RecordAnalytics> {
  // 숨길 단어(사람 이름일 수 있음)는 주소가 아니라 본문으로 보낸다 → 서버 접속 기록·브라우저 기록에 남지 않는다.
  const response = await apiFetch(`${API_BASE_URL}/analytics/records`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ start_date: start, end_date: end, exclude }),
    signal,
  });
  let data: unknown = null;
  try { data = await response.json(); } catch { /* 본문이 없어도 아래에서 안내 문구를 쓴다 */ }
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === 'string' ? detail : '기록을 분석하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  return data as RecordAnalytics;
}

// 자주 사용한 단어에서 숨길 단어(사람 이름 등). 이 기기에만 저장한다(서버·다른 기기에 저장하지 않음).
const HIDDEN_WORDS_KEY = 'record-analytics:hidden-words';
export const MAX_HIDDEN_WORDS = 50;

export async function loadHiddenWords(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(HIDDEN_WORDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((w): w is string => typeof w === 'string' && !!w.trim()).slice(0, MAX_HIDDEN_WORDS) : [];
  } catch {
    return [];
  }
}

export async function saveHiddenWords(words: string[]): Promise<void> {
  try { await AsyncStorage.setItem(HIDDEN_WORDS_KEY, JSON.stringify(words.slice(0, MAX_HIDDEN_WORDS))); } catch { /* 저장 실패는 무시(이번 화면에서는 그대로 적용) */ }
}
