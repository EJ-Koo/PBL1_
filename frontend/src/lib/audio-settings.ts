import AsyncStorage from '@react-native-async-storage/async-storage';
export type AudioKind = 'backgroundVolume' | 'effectVolume';
export type AudioSettings = Readonly<Record<AudioKind, number>>;
const KEY = 'settings:audio';
const defaults: AudioSettings = { backgroundVolume: 60, effectVolume: 40 };
let value = defaults, revision = 0;
let loading: Promise<void> | undefined;
let writes = Promise.resolve();
const listeners = new Set<() => void>();
const effects = new Set<() => void>();
export const getAudioSettings = () => value;
export const getServerAudioSettings = () => defaults;
export function subscribeAudio(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function setAudioVolume(kind: AudioKind, volume: number) {
  if (!Number.isFinite(volume)) return;
  const next = Math.round(Math.max(0, Math.min(100, volume)));
  if (value[kind] === next) return;
  revision++; value = { ...value, [kind]: next }; listeners.forEach(fn => fn());
  const saved = JSON.stringify(value);
  writes = writes.catch(() => {}).then(() => AsyncStorage.setItem(KEY, saved));
  void writes.catch(() => {});
}
export function loadAudioSettings() {
  const ticket = revision;
  return loading ??= AsyncStorage.getItem(KEY).then(raw => {
    if (!raw || ticket !== revision) return;
    const saved = JSON.parse(raw);
    for (const key of ['backgroundVolume', 'effectVolume'] as const) {
      if (typeof saved?.[key] === 'number' && Number.isFinite(saved[key])) value = { ...value, [key]: Math.round(Math.max(0, Math.min(100, saved[key]))) };
    }
    listeners.forEach(fn => fn());
  }).catch(() => {});
}
export function subscribeUiEffect(listener: () => void) { effects.add(listener); return () => { effects.delete(listener); }; }
export function playUiEffect() { if (value.effectVolume > 0) effects.forEach(fn => fn()); }
