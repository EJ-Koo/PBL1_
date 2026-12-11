import { useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/app-text';
import { UIThemePressable } from '@/components/ui-themed';
import { appleAuthError, startAppleOAuth } from '@/lib/apple-auth';
import { showNotice } from '@/lib/notice';

export function AppleAuthButton({ disabled }: { disabled?: boolean }) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);

  const onPress = async () => {
    if (lock.current || (Platform.OS !== 'web' && Platform.OS !== 'android')) return;
    lock.current = true;
    setBusy(true);
    try {
      const { authorizationUrl, redirectUri } = await startAppleOAuth(Platform.OS);
      if (Platform.OS === 'web') {
        window.location.assign(authorizationUrl);
      } else {
        // Expo Router handles the return link, including after an app restart.
        await WebBrowser.openAuthSessionAsync(authorizationUrl, redirectUri.split('?')[0]);
      }
    } catch (error) {
      showNotice('Apple 로그인', error instanceof Error ? error.message : appleAuthError);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <UIThemePressable
      accessibilityRole="button"
      accessibilityLabel="Apple로 계속하기"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || disabled || busy) && styles.dimmed]}
    >
      <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
        <Path fill="#fff" d="M17.1 12.5c0-2.1 1.7-3.2 1.8-3.3-1-1.4-2.5-1.6-3-1.6-1.3-.2-2.5.8-3.2.8-.6 0-1.6-.8-2.7-.8-1.4 0-2.7.8-3.4 2-1.5 2.5-.4 6.2 1 8.2.7 1 1.5 2.1 2.6 2.1 1 0 1.5-.7 2.8-.7s1.7.7 2.8.6c1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.2-2.3-.1 0-2.4-.9-2.4-3zm-2-6.2c.5-.7.9-1.6.8-2.5-.8 0-1.8.5-2.4 1.2-.5.6-.9 1.5-.8 2.4.9.1 1.8-.4 2.4-1.1z" />
      </Svg>
      <Text style={styles.label}>{busy ? '연결 중…' : 'Apple로 계속하기'}</Text>
    </UIThemePressable>
  );
}

const styles = StyleSheet.create({
  button: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#a8a8b0', backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { color: '#fff', fontSize: 15, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
});
