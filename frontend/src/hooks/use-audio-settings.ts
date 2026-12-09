import { useSyncExternalStore } from 'react';
import { getAudioSettings, getServerAudioSettings, subscribeAudio } from '@/lib/audio-settings';
export const useAudioSettings = () => useSyncExternalStore(subscribeAudio, getAudioSettings, getServerAudioSettings);
