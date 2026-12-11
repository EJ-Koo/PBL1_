import { loadLanguage } from '@/lib/language';
import { GroupPushGuard } from '@/components/group-push-guard';
import { AndroidExitGuard } from '@/components/android-exit-guard';
import { QuestProvider } from '@/store/quest-context';
import { SessionGuard } from '@/components/session-guard';
import { Stack, pageTransition } from '@/components/app-stack';
import { MotionPreference, useSystemReducedMotion } from '@/components/ui/motion';
import { useEffect } from 'react';
import { loadAudioSettings } from '@/lib/audio-settings';
import { UiSoundEffects } from '@/components/ui-sound-effects';
import { loadSettings } from '@/lib/settings';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { DesignFonts, KoreanFonts } from '@/constants/ui-design';

import { AdminProvider } from '@/store/admin-context';
import { DiaryProvider } from '@/store/diary-context';
import { ShopProvider } from '@/store/shop-context';
import { ShopMusic } from '@/components/shop-music';
import { NoticeDialogHost } from '@/components/notice-dialog-host';
import { EquippedCursor } from '@/components/equipped-cursor';
import { UIThemeProvider } from '@/components/ui-themed';

export default function RootLayout() {
  useEffect(() => { void loadSettings(); void loadAudioSettings(); void loadLanguage(); }, []);
  const reducedMotion = useSystemReducedMotion();
  const [fontsLoaded, fontError] = useFonts({
    [DesignFonts.regular]: require('../../assets/fonts/Orbitron-Regular.ttf'),
    [DesignFonts.bold]: require('../../assets/fonts/Orbitron-Bold.ttf'),
    [KoreanFonts.regular]: require('../../assets/fonts/EliceDigitalBaeum_Regular.ttf'),
    [KoreanFonts.bold]: require('../../assets/fonts/EliceDigitalBaeum_Bold.ttf'),
  });
  if (!fontsLoaded && !fontError) return null;

  return (
    <MotionPreference.Provider value={reducedMotion}>
    <AdminProvider>
      <DiaryProvider>
        <ShopProvider>
          <UIThemeProvider>
          <QuestProvider>
          {/* [ADDED 2026-11-10] 상점에서 장착한 배경음악 (모든 화면에서 이어서 재생) */}
          <ShopMusic /><UiSoundEffects />
          <StatusBar style="light" />
          <AndroidExitGuard />
          <Stack initialRouteName="login" screenOptions={{ ...pageTransition, animation: reducedMotion ? 'none' : pageTransition.animation, headerShown: false, title: '오늘의 별일' }}>
            <Stack.Screen name="login" />
            <Stack.Screen name="signup" />
            <Stack.Screen name="apple-callback" />
            <Stack.Screen name="index" />
            <Stack.Screen name="search" />
            <Stack.Screen name="archive" />
            <Stack.Screen name="write" />
            <Stack.Screen name="planet/[id]" />
            <Stack.Screen name="records/analytics" />
            <Stack.Screen name="admin/login" />
            <Stack.Screen name="admin/index" />
          </Stack>
          <NoticeDialogHost /><SessionGuard /><GroupPushGuard /><EquippedCursor />
          </QuestProvider>
          </UIThemeProvider>
        </ShopProvider>
      </DiaryProvider>
    </AdminProvider>
    </MotionPreference.Provider>
  );
}
