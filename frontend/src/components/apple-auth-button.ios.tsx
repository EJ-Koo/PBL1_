import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { appleAuthError, loginWithApple, randomAppleToken } from '@/lib/apple-auth';
import { authSession } from '@/lib/auth-session';
import { showNotice } from '@/lib/notice';

export function AppleAuthButton({ disabled }: { disabled?: boolean }) {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    void AppleAuthentication.isAvailableAsync().then(setAvailable).catch(() => {});
  }, []);

  const onPress = async () => {
    if (disabled || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const revision = authSession.getRevision();
      const nonce = await randomAppleToken();
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce),
      });
      if (!credential.identityToken) throw new Error(appleAuthError);
      await loginWithApple(credential.identityToken, nonce, revision);
      if (authSession.getSnapshot().session) router.replace('/');
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') return;
      showNotice('Apple 로그인', error instanceof Error && /[가-힣]/.test(error.message) ? error.message : appleAuthError);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  if (!available) return null;
  return (
    <View style={(disabled || busy) && styles.dimmed} pointerEvents={disabled || busy ? 'none' : 'auto'} accessibilityElementsHidden={disabled || busy}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE}
        cornerRadius={10}
        style={styles.button}
        onPress={onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: '100%', height: 44 },
  dimmed: { opacity: 0.6 },
});
