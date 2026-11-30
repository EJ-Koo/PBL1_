// [2026-11-30] 날짜 입력(앱): YYYY-MM-DD 로 입력한다(앱에 날짜 선택 모듈을 새로 추가하지 않음). 웹은 date-field.web.tsx.
import { StyleSheet } from 'react-native';

import { TextInput } from '@/components/app-text';

type Props = { value: string; min?: string; max?: string; label: string; onChange: (value: string) => void; testID?: string };

export function DateField({ value, label, onChange, testID }: Props) {
  return <TextInput accessibilityLabel={label} testID={testID} value={value} onChangeText={onChange} placeholder="YYYY-MM-DD"
    placeholderTextColor="#7E86A3" keyboardType="numbers-and-punctuation" maxLength={10} style={styles.input} />;
}

const styles = StyleSheet.create({
  input: { height: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(184,174,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.05)', color: '#EEF0FA', fontSize: 15 },
});
