import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { AccountPage, accountStyles as s } from '@/components/account-page';
import { Text, TextInput } from '@/components/app-text';
import { UIThemePressable as Pressable } from '@/components/ui-themed';
import { deleteAccount } from '@/lib/account-api';
import { authSession } from '@/lib/auth-session';
import { disableGroupPush } from '@/lib/group-push';
import { useDiary } from '@/store/diary-context';
export default function DeleteAccount() {
  const { accessToken, logout } = useDiary();
  const [confirmation, setConfirmation] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false);
  const submit = async () => {
    if (lock.current || confirmation !== '탈퇴합니다' || !accessToken) return;
    lock.current = true; setBusy(true); setError('');
    const revision = authSession.getRevision(), owner = authSession.getSnapshot().session?.user_id;
    try {
      await deleteAccount(accessToken, confirmation);
      if (authSession.getRevision() !== revision) return;
      // Account deletion already removes server devices. Local cleanup is best effort.
      if (owner) await disableGroupPush(accessToken, owner).catch(() => {});
      logout(); router.replace('/login');
    } catch (e) { if (authSession.getRevision() === revision) setError(e instanceof Error ? e.message : '탈퇴를 완료하지 못했어요.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <AccountPage title="회원 탈퇴">
    <Text style={s.text}>탈퇴하면 내 일기·행성·사진·프로필·구매 내역·답글·채팅이 삭제되며 복구할 수 없어요. 다른 멤버가 있는 그룹은 남은 멤버에게 소유권이 넘어가요. 나만 있는 그룹은 삭제돼요.</Text>
    <Text style={s.text}>정말 탈퇴하려면 아래에 ‘탈퇴합니다’를 입력한 뒤 최종 탈퇴 버튼을 눌러주세요.</Text>
    <TextInput accessibilityLabel="탈퇴 확인 문구" value={confirmation} onChangeText={setConfirmation} style={s.input} editable={!busy} autoCorrect={false}/>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Pressable accessibilityRole="button" disabled={busy || confirmation !== '탈퇴합니다'} onPress={() => void submit()} style={[s.button, (busy || confirmation !== '탈퇴합니다') && s.disabled]}><Text style={s.text}>{busy ? '탈퇴 처리 중…' : '최종 탈퇴 · 복구 불가'}</Text></Pressable>
    <Pressable accessibilityRole="link" disabled={busy} style={s.button} onPress={() => router.replace('/')}><Text style={s.text}>취소하고 돌아가기</Text></Pressable>
  </AccountPage>;
}
