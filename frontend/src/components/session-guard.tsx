import { UIThemeView } from '@/components/ui-themed';
import { useEffect } from 'react';
import { router, useGlobalSearchParams, useRootNavigationState, useSegments } from 'expo-router';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { groupInviteCode, groupInviteHome } from '@/lib/group-invite';
import { useDiary } from '@/store/diary-context';

export function SessionGuard() {
  const { isRestoring, isLoggedIn, dataLoading } = useDiary();
  const segments = useSegments();
  const navigation = useRootNavigationState();
  const page = segments[0] as string | undefined;
  const { invite } = useGlobalSearchParams<{ invite?: string }>();
  const code = groupInviteCode(invite);
  const homePage = page === undefined || page === 'index';
  const admin = page === 'admin';
  const authForm = page === 'login' || page === 'signup';
  const authCallback = page === 'apple-callback';
  const utilityPage = page === 'terms' || page === 'privacy';
  const publicPage = authForm || authCallback || utilityPage;
  useEffect(() => {
    if (!navigation?.key || isRestoring || admin) return;
    if (!isLoggedIn && !publicPage) {
      router.replace(homePage && code ? { pathname: '/login', params: { invite: code } } : '/login');
    } else if (isLoggedIn && authForm) router.replace(groupInviteHome(code));
  }, [navigation?.key, isRestoring, isLoggedIn, admin, publicPage, authForm, homePage, code]);
  if (admin || utilityPage || authCallback || (!isRestoring && (!isLoggedIn || !dataLoading))) return null;
  return <UIThemeView accessibilityLabel={isRestoring ? '로그인 복원 중' : '기록 불러오는 중'} style={styles.cover}><ActivityIndicator color="#d4d6e0" /></UIThemeView>;
}
const styles = StyleSheet.create({ cover: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#03040a', alignItems: 'center', justifyContent: 'center', zIndex: 1000 } });
