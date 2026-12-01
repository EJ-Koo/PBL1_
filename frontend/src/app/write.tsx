import { UIThemeView } from '@/components/ui-themed';
// [MODIFIED 2026-11-05] 일기 수정 화면 (/write?id=...). 행성 상세의 "수정"에서 열린다.
// 새 일기 작성은 홈 화면 왼쪽 탭에서 하고, 두 화면 모두 fffju 일기 작성 디자인(DiaryComposer)을 쓴다.
import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { DiaryComposer } from '@/components/diary-composer';
import { DesignPaint } from '@/constants/ui-design';
import { goBackSafe } from '@/lib/navigation';
import { useDiary } from '@/store/diary-context';

export default function WriteRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { isLoggedIn, isRestoring, dataLoading, getEntry } = useDiary();

  // 웹에서 새로고침하면 로그인 정보가 사라지므로 로그인 화면으로 보낸다.
  useEffect(() => {
    if (!isRestoring && !isLoggedIn) router.replace('/login');
  }, [isLoggedIn, isRestoring]);

  // 수정할 일기를 못 찾으면(잘못된 주소 등) 홈으로 돌려보낸다.
  const entry = id ? getEntry(id) : undefined;
  useEffect(() => {
    if (!isRestoring && !dataLoading && isLoggedIn && !entry) router.replace('/');
  }, [isLoggedIn, isRestoring, dataLoading, entry]);

  if (isRestoring || dataLoading || !isLoggedIn || !entry) return <UIThemeView style={styles.screen} />;

  return (
    <UIThemeView style={styles.screen}>
      <DiaryComposer editId={entry.id} onBack={goBackSafe} onSaved={goBackSafe} />
    </UIThemeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: DesignPaint.background },
});
