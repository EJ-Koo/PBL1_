import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/app-text';
import { authSession } from '@/lib/auth-session';
import { useLanguage } from '@/lib/language';
import { apiStarSmash, type StarSmashAction, type StarSmashStatus } from '@/lib/quest-api';

const roundMs = 20_000;
const positions = [
  { left: '10%', top: '19%' }, { left: '67%', top: '8%' }, { left: '39%', top: '47%' },
  { left: '13%', top: '69%' }, { left: '68%', top: '57%' }, { left: '36%', top: '6%' },
  { left: '4%', top: '40%' }, { left: '60%', top: '30%' }, { left: '42%', top: '74%' },
] as const;

export function StarSmashGame({ token, onClose, onLateReward }: { token: string; onClose: () => void; onLateReward: () => void }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const revision = authSession.getRevision();
  const active = useRef(false);
  const requestPending = useRef(false);
  const pendingHits = useRef(new Set<number>());
  const [pendingMask, setPendingMask] = useState(0);
  const [round, setRound] = useState<StarSmashStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);

  const request = useCallback(async (action?: StarSmashAction) => {
    const hit = action && 'slot' in action ? action : null;
    if (hit) {
      if (pendingHits.current.has(hit.slot)) return;
      pendingHits.current.add(hit.slot);
      setPendingMask(mask => mask | (1 << hit.slot));
    } else {
      if (requestPending.current) return;
      requestPending.current = true;
      setBusy(true);
    }
    setError(null);
    const sentAt = Date.now();
    try {
      const result = await apiStarSmash(token, action);
      if (!active.current || revision !== authSession.getRevision()) return;
      if (hit) {
        setRound(previous => previous?.day === result.day ? { ...previous, hits: previous.hits | result.hits } : previous);
        return;
      }
      const receivedAt = Date.now();
      setRound(result);
      setNow(receivedAt);
      setStartedAt(result.elapsed_ms === null ? null : (sentAt + receivedAt) / 2 - result.elapsed_ms);
    } catch (reason) {
      if (active.current && revision === authSession.getRevision()) {
        setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : t('연결을 확인하고 다시 시도해 주세요.'));
      }
    } finally {
      if (hit) {
        pendingHits.current.delete(hit.slot);
        if (active.current) setPendingMask(mask => mask & ~(1 << hit.slot));
        else if (revision === authSession.getRevision()) onLateReward();
      } else {
        requestPending.current = false;
        if (active.current) setBusy(false);
      }
    }
  }, [token, revision, t, onLateReward]);

  useEffect(() => {
    active.current = true;
    void request();
    return () => { active.current = false; };
  }, [request]);

  const elapsed = startedAt === null ? 0 : Math.max(0, now - startedAt);
  const playing = startedAt !== null && elapsed < roundMs;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(timer);
  }, [playing]);

  const slot = Math.floor(elapsed / 1000);
  const score = (round?.hits ?? 0).toString(2).replaceAll('0', '').length;
  const showStar = playing && !(((round?.hits ?? 0) | pendingMask) & (1 << slot));
  const close = () => { if (!requestPending.current) onClose(); };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>{t('별 부수기')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('닫기')} disabled={busy} onPress={close} style={styles.close}>
          <Text style={styles.title}>×</Text>
        </Pressable>
      </View>
      <View style={styles.stats}>
        <Text style={styles.stat}>{t('남은 시간')} {Math.max(0, Math.ceil((roundMs - elapsed) / 1000))}s</Text>
        <Text style={styles.stat}>✦ {score}</Text>
      </View>
      <View style={styles.arena}>
        {showStar && round && <Pressable key={slot} accessibilityRole="button" accessibilityLabel={t('별 부수기')}
          disabled={busy} onPress={() => { void request({ day: round.day, slot }); }}
          style={({ pressed }) => [styles.star, positions[slot % positions.length], pressed && { opacity: 0.5 }]}>
          <Text style={styles.starIcon}>✦</Text>
        </Pressable>}
        {playing && !showStar && <View pointerEvents="none" style={[styles.star, positions[slot % positions.length]]}>
          <Text style={styles.fragments}>· ✧ ·</Text>
        </View>}
        {!playing && <View style={styles.center}>
          <Text style={styles.message}>
            {round?.elapsed_ms === null ? t('20초 동안 나타나는 별을 누르세요. 별 하나당 1코인, 하루 한 판이에요.')
              : round && !pendingMask ? t('별 {count}개를 부숴 {count}코인을 받았어요.', { count: score })
                : t('별 부수기 확인 중…')}
          </Text>
          {round?.elapsed_ms === null && !error && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void request({ start: true })} style={styles.button}>
            <Text style={styles.buttonText}>{t('시작')}</Text>
          </Pressable>}
          {round && round.elapsed_ms !== null && !busy && !pendingMask && <Pressable accessibilityRole="button" onPress={close} style={styles.button}>
            <Text style={styles.buttonText}>{t('확인')}</Text>
          </Pressable>}
        </View>}
      </View>
      {error && <View style={styles.error}>
        <Text accessibilityRole="alert" style={styles.message}>{error}</Text>
        {!playing && <Pressable accessibilityRole="button" disabled={busy || !!pendingMask} onPress={() => void request()} style={styles.button}>
          <Text style={styles.buttonText}>{t('다시 불러오기')}</Text>
        </Pressable>}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#070810', paddingHorizontal: 20, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#797e97', paddingBottom: 8 },
  title: { fontSize: 25, color: '#f7f7ff', fontWeight: 'bold' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 14 },
  stat: { fontSize: 16, color: '#f9e6a0' },
  arena: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#393d57', backgroundColor: '#0c1020' },
  center: { alignItems: 'center', padding: 20, gap: 18 },
  message: { color: '#e9eaf6', textAlign: 'center', fontSize: 16, lineHeight: 24 },
  star: { position: 'absolute', width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  starIcon: { fontSize: 55, color: '#ffe891', textShadowColor: '#efab45', textShadowRadius: 12 },
  fragments: { fontSize: 26, color: '#ffe891' },
  button: { minHeight: 44, justifyContent: 'center', borderRadius: 24, backgroundColor: '#e0e2ef', paddingHorizontal: 24 },
  buttonText: { color: '#141626', fontSize: 16, fontWeight: 'bold' },
  error: { alignItems: 'center', gap: 8, paddingTop: 8 },
});
