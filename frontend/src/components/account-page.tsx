import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { ScrollView } from '@/components/app-scroll-view';
import { Text } from '@/components/app-text';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';
import type { ReactNode } from 'react';
export function AccountPage({ title, children }: { title: string; children: ReactNode }) {
  return <View style={accountStyles.screen}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={accountStyles.scroll}>
    <View style={accountStyles.panel}>
      <Pressable accessibilityRole="link" onPress={() => router.replace('/login')} style={accountStyles.link}><Text style={accountStyles.text}>‹ 로그인으로</Text></Pressable>
      <Text accessibilityRole="header" style={accountStyles.title}>{title}</Text>{children}
    </View>
  </ScrollView></View>;
}
export const accountStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#03040a' }, scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, paddingVertical: 64 },
  panel: { width: '100%', maxWidth: 560, padding: 24, gap: 18, borderWidth: 1, borderColor: '#a5a8b3', backgroundColor: '#151620' },
  title: { fontFamily: DesignFonts.bold, color: '#fff', fontSize: 24, lineHeight: 34 },
  text: { fontFamily: DesignFonts.regular, color: '#d5d7e0', fontSize: 15, lineHeight: 25 },
  input: { color: '#fff', fontSize: 16, minHeight: 48, borderWidth: 1, borderColor: '#8e93a5', padding: 12 },
  button: { minHeight: 48, padding: 12, borderWidth: 1, borderColor: '#d5d7e0', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 }, link: { minHeight: 44, justifyContent: 'center' }, error: { color: '#ffacbd', fontSize: 14, lineHeight: 23 },
});
