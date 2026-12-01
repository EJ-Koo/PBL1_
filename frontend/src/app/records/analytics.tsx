import { UIThemeView } from '@/components/ui-themed';
// [2026-11-30] 나의 기록 분석 화면 경로(/records/analytics). 메뉴의 '나의 기록 분석'에서 열린다.
// 근거 일기 → 행성 상세 → 뒤로 가기 하면 이 화면(선택한 기간·결과 유지)으로 돌아온다. 새로고침하면 주소의 기간으로 다시 분석한다.
import { useEffect } from 'react';
import { router } from 'expo-router';


import { RecordAnalyticsScreen } from '@/components/record-analytics-screen';
import { goBackSafe } from '@/lib/navigation';
import { useDiary } from '@/store/diary-context';

export default function RecordAnalyticsRoute() {
  const { isLoggedIn, isRestoring } = useDiary();

  // 로그인하지 않았으면(또는 세션이 끝났으면) 로그인 화면으로 보낸다. 통계는 본인만 볼 수 있다.
  useEffect(() => {
    if (!isRestoring && !isLoggedIn) router.replace('/login');
  }, [isLoggedIn, isRestoring]);

  if (isRestoring || !isLoggedIn) return <UIThemeView style={{ flex: 1, backgroundColor: '#070912' }} />;

  return <RecordAnalyticsScreen onBack={goBackSafe} onOpenEntry={(id) => router.push(`/planet/${id}`)} />;
}
