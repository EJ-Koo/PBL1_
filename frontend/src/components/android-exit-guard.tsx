import { useNavigationContainerRef } from 'expo-router';
import { useEffect } from 'react';
import { Alert, BackHandler, Keyboard, Platform } from 'react-native';

import { getLanguage } from '@/lib/language';
import { translate } from '@/lib/translations';

/** Mount before the stack so newer screen and popup listeners run first. */
export function AndroidExitGuard() {
  const navigation = useNavigationContainerRef();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let confirming = false;
    const clearConfirmation = () => { confirming = false; };

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isReady()) return false;
      if (Keyboard.isVisible()) {
        Keyboard.dismiss();
        return true;
      }
      if (navigation.canGoBack()) return false;
      if (confirming) return true;

      confirming = true;
      const language = getLanguage();
      Alert.alert(
        translate(language, '앱 종료'),
        translate(language, '오늘의 별일을 종료할까요?'),
        [
          { text: translate(language, '취소'), style: 'cancel', onPress: clearConfirmation },
          {
            text: translate(language, '종료'),
            onPress: () => {
              clearConfirmation();
              BackHandler.exitApp();
            },
          },
        ],
        { cancelable: true, onDismiss: clearConfirmation },
      );
      return true;
    });

    return () => subscription.remove();
  }, [navigation]);

  return null;
}
