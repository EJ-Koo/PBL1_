/* eslint-disable react-hooks/immutability -- Expo audio exposes mutable volume. */
import { useAudioPlayer } from 'expo-audio';
import { useEffect } from 'react';
import { useAudioSettings } from '@/hooks/use-audio-settings';
import { subscribeUiEffect } from '@/lib/audio-settings';
export function UiSoundEffects() {
  const player = useAudioPlayer(require('../../assets/audio/star.wav'));
  const { effectVolume } = useAudioSettings();
  useEffect(() => { player.volume = effectVolume / 100; }, [player, effectVolume]);
  useEffect(() => {
    let alive = true;
    const remove = subscribeUiEffect(() => {
      if (!player.isLoaded || effectVolume === 0) return;
      void player.seekTo(0).then(() => { if (alive) player.play(); }).catch(() => {});
    });
    return () => { alive = false; remove(); };
  }, [player, effectVolume]);
  return null;
}
