import AsyncStorage from '@react-native-async-storage/async-storage';
import { diaryWritePreferencesKey, parseDiaryWritePreferences, type DiaryWritePreferences } from './diary-write-preferences';

const pending = new Map<string, Promise<void>>();
export async function readDiaryWritePreferences(owner: string) {
  // Reopening immediately after saving must not restore an earlier snapshot.
  await pending.get(owner)?.catch(() => {});
  return parseDiaryWritePreferences(await AsyncStorage.getItem(diaryWritePreferencesKey(owner)));
}
export function saveDiaryWritePreferences(owner: string, value: DiaryWritePreferences) {
  const snapshot = JSON.stringify(value);
  const next = (pending.get(owner) ?? Promise.resolve()).catch(() => {}).then(() =>
    AsyncStorage.setItem(diaryWritePreferencesKey(owner), snapshot));
  pending.set(owner, next);
  void next.finally(() => { if (pending.get(owner) === next) pending.delete(owner); }).catch(() => {});
  return next;
}
