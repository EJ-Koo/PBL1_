import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { UIThemePressable } from '@/components/ui-themed';
import { appendDictation, isDictationAvailable, prepareDictation, type DictationSession } from '@/lib/dictation';
import { useLanguage } from '@/lib/language';
import { confirmChoice, showNotice } from '@/lib/notice';

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  maxLength?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};
let disclosureAccepted = false;

export function DictationButton({ value, onChangeText, maxLength, disabled, style }: Props) {
  const { language, t } = useLanguage();
  const [available, setAvailable] = useState(false);
  const [active, setActive] = useState(false);
  const session = useRef<DictationSession | null>(null);
  const focused = useRef(false);
  const draft = useRef({ value, onChangeText, maxLength, disabled });
  useLayoutEffect(() => { draft.current = { value, onChangeText, maxLength, disabled }; }, [value, onChangeText, maxLength, disabled]);

  const cancel = useCallback(() => {
    const current = session.current;
    session.current = null;
    if (current) {
      current.cancel();
      setActive(false);
    }
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    setAvailable(isDictationAvailable());
    return () => {
      focused.current = false;
      cancel();
    };
  }, [cancel]));
  useEffect(() => {
    if (disabled) cancel();
  }, [cancel, disabled]);
  useEffect(() => {
    if (!active) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') cancel();
    });
    return () => subscription.remove();
  }, [active, cancel]);

  if (!available) return null;
  const atLimit = maxLength !== undefined && value.length >= maxLength;
  const blocked = disabled || (!active && atLimit);
  const label = t(active ? '음성 입력 중지' : '음성으로 입력');

  const start = () => {
    const field = draft.current;
    if (!focused.current || field.disabled || session.current ||
      (field.maxLength !== undefined && field.value.length >= field.maxLength)) return;
    const next = prepareDictation(language === 'ko' ? 'ko-KR' : 'en-US', {
      onText(transcript) {
        if (session.current !== next) return;
        const field = draft.current;
        const updated = appendDictation(field.value, transcript, field.maxLength);
        if (updated !== field.value) {
          field.value = updated;
          field.onChangeText(updated);
        }
      },
      onError(message) {
        if (session.current === next) showNotice(t('음성 입력'), t(message));
      },
      onEnd() {
        if (session.current === next) {
          session.current = null;
          setActive(false);
        }
      },
    });
    if (!next) {
      showNotice(t('음성 입력'), t('다른 입력창의 음성 입력이 끝난 뒤 다시 시도해주세요.'));
      return;
    }
    session.current = next;
    setActive(true);
    next.start();
  };

  const onPress = () => {
    if (session.current) session.current.stop();
    else if (disclosureAccepted) start();
    else confirmChoice(
      t('음성 입력'),
      t('기기나 브라우저에 따라 말한 내용이 음성 인식 서비스 제공자에게 전송될 수 있어요.'),
      t('음성 입력 시작'),
      () => {
        disclosureAccepted = true;
        start();
      },
    );
  };

  return (
    <UIThemePressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: blocked, selected: active }}
      disabled={blocked} onPress={onPress}
      style={({ pressed }) => [styles.button, style, active && styles.active, (pressed || blocked) && styles.dimmed]}>
      <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
        {active
          ? <Path fill="#fff" d="M6 6h12v12H6z" />
          : <Path fill="none" stroke="#fff" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"
              d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm6-3a6 6 0 0 1-12 0m6 6v3m-3 0h6" />}
      </Svg>
    </UIThemePressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, flexShrink: 0, justifyContent: 'center', alignItems: 'center', borderRadius: 8 },
  active: { backgroundColor: '#a83453' },
  dimmed: { opacity: 0.55 },
});
