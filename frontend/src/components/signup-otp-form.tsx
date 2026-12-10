import { Platform, StyleSheet } from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { otpClock, secondsLeft, validOtp, type OtpState } from '@/lib/signup-otp';

type Props = {
  state: OtpState; onCode(value: string): void; onEmail(value: string): void;
  onVerify(): void; onResend(): void; onResume(): void; onChangeEmail(): void; onLogin(): void;
};
export function SignupOtpForm({ state, onCode, onEmail, onVerify, onResend, onResume, onChangeEmail, onLogin }: Props) {
  const busy = state.busy !== null || state.restoring;
  const expiry = secondsLeft(state.expiresAt, state.now);
  const wait = secondsLeft(state.resendAt, state.now);
  const expired = state.expiresAt > 0 && expiry === 0;
  const verifyDisabled = busy || !validOtp(state.code) || expired;
  return <View style={styles.content}>
    {state.phase === 'email' ? <>
      <Text style={styles.body}>가입 신청한 이메일을 입력해주세요. 비밀번호 없이 이메일 인증을 계속할 수 있어요.</Text>
      <TextInput accessibilityLabel="인증할 이메일" placeholder="이메일" placeholderTextColor="#9095a4" value={state.email}
        onChangeText={onEmail} style={styles.emailInput} editable={!busy} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Pressable accessibilityRole="button" disabled={busy} onPress={onResume} style={[styles.button, busy && styles.disabled]}><Text style={styles.buttonText}>인증 계속하기</Text></Pressable>
    </> : <>
      <Text selectable style={styles.body}>{state.email}</Text>
      <Text style={styles.body}>메일의 인증번호 6자리를 입력해주세요. 아직 링크가 담긴 메일이라면 기존처럼 링크로 인증한 뒤 로그인할 수도 있어요.</Text>
      <TextInput testID="signup-otp" accessibilityLabel="이메일 인증번호 6자리" value={state.code} onChangeText={onCode}
        placeholder="000000" placeholderTextColor="#9095a4" style={styles.codeInput} editable={!busy} maxLength={6}
        inputMode="numeric" keyboardType="number-pad" autoComplete={Platform.OS === 'android' ? 'email-otp' : 'one-time-code'}
        textContentType="oneTimeCode" importantForAutofill="yes" autoCapitalize="none" autoCorrect={false}
        onSubmitEditing={onVerify} returnKeyType="done" />
      <Text style={[styles.body, expired && styles.error]}>{state.expiresAt
        ? expired ? '유효시간이 지났어요. 인증번호를 다시 발송해주세요.' : `인증번호 유효시간 ${otpClock(expiry)}`
        : '이전 메일의 인증번호를 입력하거나 인증 메일을 다시 발송해주세요.'}</Text>
      <Pressable testID="verify-signup" accessibilityRole="button" accessibilityState={{ disabled: verifyDisabled, busy: state.busy === 'verify' }}
        disabled={verifyDisabled} onPress={onVerify} style={[styles.button, verifyDisabled && styles.disabled]}>
        <Text style={styles.buttonText}>{state.busy === 'verify' ? '인증 중…' : '인증 완료'}</Text>
      </Pressable>
      <Pressable testID="resend-signup" accessibilityRole="button" accessibilityState={{ disabled: busy || wait > 0, busy: state.busy === 'resend' }}
        disabled={busy || wait > 0} onPress={onResend} style={[styles.secondary, (busy || wait > 0) && styles.disabled]}>
        <Text style={styles.body}>{state.busy === 'resend' ? '발송 중…' : wait > 0 ? `인증번호 재발송 (${wait}초 후)` : '인증번호 재발송'}</Text>
      </Pressable>
    </>}
    {!!state.error && <Text accessibilityRole="alert" style={[styles.body, styles.error]}>{state.error}</Text>}
    {!!state.notice && <Text accessibilityLiveRegion="polite" style={styles.body}>{state.notice}</Text>}
    <Pressable accessibilityRole="button" disabled={busy} onPress={onChangeEmail} style={styles.secondary}><Text style={styles.link}>이메일 수정 · 회원가입으로 돌아가기</Text></Pressable>
    <Pressable accessibilityRole="link" disabled={busy} onPress={onLogin} style={styles.secondary}><Text style={styles.link}>링크로 인증했거나 이미 가입했다면 로그인</Text></Pressable>
  </View>;
}
const styles = StyleSheet.create({
  content: { gap: 16 }, body: { color: '#d1d3de', fontSize: 14, lineHeight: 23 },
  emailInput: { height: 50, borderWidth: 1, borderColor: '#7a7e8a', borderRadius: 12, backgroundColor: '#171920b8', color: '#f4f5fa', paddingHorizontal: 14, fontSize: 14 },
  codeInput: { height: 56, borderWidth: 1, borderColor: '#7a7e8a', borderRadius: 12, backgroundColor: '#171920b8', color: '#f4f5fa', fontSize: 25, letterSpacing: 8, textAlign: 'center' },
  button: { minHeight: 52, borderWidth: 1, borderColor: '#f3f4fa', borderRadius: 12, backgroundColor: '#dfe2ec', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#151822', fontSize: 17, fontWeight: '700' },
  secondary: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  disabled: { opacity: 0.5 }, error: { color: '#ffb5bc' },
  link: { color: '#c6c9d5', fontSize: 13, lineHeight: 22, textDecorationLine: 'underline', textAlign: 'center' },
});
