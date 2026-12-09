import { API_BASE_URL } from './api-config';
import { apiFetch } from './auth-session';

export type DailyQuest = {
  quest_id: 'daily_diary'; day: string; cycle: number; completed: boolean;
  progress: 0 | 1; target: 1; reward: 5 | 10; awarded: 0 | 5 | 10; coins: number;
  reset_allowed: boolean; after_reset: boolean; next_reset_at: string;
};

async function request(token: string, action: 'sync' | 'reset'): Promise<DailyQuest> {
  const response = await apiFetch(`${API_BASE_URL}/me/quests/${action}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const message = response.status === 404 ? '퀘스트 서버가 아직 준비되지 않았어요. 잠시 후 다시 시도해주세요.'
      : typeof data?.detail === 'string' ? data.detail : '퀘스트를 불러오지 못했어요. 잠시 후 다시 시도해주세요.';
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}
export const apiSyncQuest = (token: string) => request(token, 'sync');
export const apiResetQuest = (token: string) => request(token, 'reset');

export type MeteorId = 1 | 2 | 3 | 4 | 5;
export type MeteorQuest = { day: string; cycle: number; cleared: MeteorId[]; target: 3 | 5; reward: 3 | 5; awarded: 0 | 3 | 5 };
export type MeteorHit = { day: string; cycle: number; meteor: MeteorId };

export type StarSmashStatus = { day: string; elapsed_ms: number | null; hits: number; destroyed_ids: string[]; round_id: string | null };
export type StarSmashAction = { start: true } | { day: string; diary_id: string; round_id: string | null };
export const STAR_SMASH_LASER_TRAVEL_MS = 235;

export async function apiStarSmash(token: string, action?: StarSmashAction): Promise<StarSmashStatus> {
  const response = await apiFetch(`${API_BASE_URL}/me/quests/star-smash`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(action ?? {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(typeof data?.detail === 'string' ? data.detail : '별 부수기 퀘스트를 불러오지 못했어요.');
  return { ...data, destroyed_ids: data.destroyed_ids ?? [], round_id: data.round_id ?? null };
}

export async function apiMeteorQuest(token: string, hit?: MeteorHit): Promise<MeteorQuest> {
  const response = await apiFetch(`${API_BASE_URL}/me/quests/meteors`, {
    method: hit ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(hit && { 'Content-Type': 'application/json' }) },
    body: hit ? JSON.stringify(hit) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(typeof data?.detail === 'string' ? data.detail : '우주쓰레기 퀘스트를 불러오지 못했어요.');
  }
  return { ...data, cycle: data.cycle ?? 0, target: data.target ?? 3, reward: data.reward ?? 3 };
}
