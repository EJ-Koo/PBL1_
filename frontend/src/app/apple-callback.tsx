import { router, useLocalSearchParams, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { Text } from '@/components/app-text';
import { UIThemeView } from '@/components/ui-themed';
import { appleAuthError, completeAppleOAuth } from '@/lib/apple-auth';
import { authSession } from '@/lib/auth-session';
import { showNotice } from '@/lib/notice';
import { useDiary } from '@/store/diary-context';

export default function AppleCallback() {
  const { isLoggedIn, isRestoring } = useDiary();
  const navigation = useRootNavigationState();
  const { code, state, error, error_code: errorCode } = useLocalSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (!navigation?.key || isRestoring || started.current) return;
    started.current = true;
    if (isLoggedIn) {
      router.replace('/');
      return;
    }

    void completeAppleOAuth(
      typeof state === 'string' ? state : undefined,
      typeof code === 'string' ? code : undefined,
      typeof error === 'string' ? error : undefined,
      typeof errorCode === 'string' ? errorCode : undefined,
    ).catch((failure: unknown) => {
      const message = failure instanceof Error && /[가-힣]/.test(failure.message) ? failure.message : appleAuthError;
      showNotice('Apple 로그인', message);
    }).finally(() => {
      router.replace(authSession.getSnapshot().session ? '/' : '/login');
    });
  }, [code, state, error, errorCode, isLoggedIn, isRestoring, navigation?.key]);

  return (
    <UIThemeView style={styles.screen} accessibilityRole="progressbar">
      <ActivityIndicator color="#d4d6e0" />
      <Text style={styles.label}>Apple 로그인 확인 중…</Text>
    </UIThemeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#03040a', justifyContent: 'center', alignItems: 'center', gap: 14 },
  label: { color: '#f1f1f7', fontSize: 14 },
});
