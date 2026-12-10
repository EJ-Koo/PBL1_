import { playUiEffect } from '@/lib/audio-settings';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/app-text';
import { UniverseCanvas } from '@/components/universe-scene';
import { useOrbitInput } from '@/hooks/use-orbit-input';
import { authSession } from '@/lib/auth-session';
import { useLanguage } from '@/lib/language';
import { apiStarSmash, STAR_SMASH_LASER_TRAVEL_MS, type StarSmashAction, type StarSmashStatus } from '@/lib/quest-api';
import type { DiaryEntry } from '@/store/diary-context';

const roundMs = 20_000;
const GameUniverse = memo(UniverseCanvas);
const NO_DESTROYED_PLANETS: readonly string[] = [];
export function StarSmashGame({ token, entries, onClose, onLateReward }: {
  token: string; entries: DiaryEntry[]; onClose: () => void; onLateReward: () => void;
}) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const revision = authSession.getRevision();
  const active = useRef(false);
  const requestPending = useRef(false);
  const pendingHits = useRef(new Set<string>());
  const [pendingPlanets, setPendingPlanets] = useState<ReadonlySet<string>>(new Set());
  const [shots, setShots] = useState<ReadonlySet<string>>(new Set());
  const shotTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [round, setRound] = useState<StarSmashStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);

  const request = useCallback(async (action?: StarSmashAction) => {
    const hit = action && 'diary_id' in action ? action : null;
    if (hit) {
      const id = hit.diary_id;
      if (pendingHits.current.has(id) || shotTimers.current.has(id)) return;
      pendingHits.current.add(hit.diary_id);
      setPendingPlanets(new Set(pendingHits.current));
      setShots(current => new Set([...current, id]));
      shotTimers.current.set(id, setTimeout(() => {
        shotTimers.current.delete(id);
        setShots(current => new Set([...current].filter(shot => shot !== id)));
      }, STAR_SMASH_LASER_TRAVEL_MS));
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
        setRound(previous => previous?.day === result.day && previous.round_id === result.round_id ? {
          ...previous,
          hits: previous.hits | result.hits,
          destroyed_ids: [...new Set([...previous.destroyed_ids, ...result.destroyed_ids])],
        } : previous);
        if (hit.day !== result.day || hit.round_id !== result.round_id) {
          setError(t('게임 진행이 바뀌었어요. 퀘스트를 다시 열어주세요.'));
          setStartedAt(null);
          setRound(null);
        }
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
        pendingHits.current.delete(hit.diary_id);
        if (active.current) {
          setPendingPlanets(new Set(pendingHits.current));
        }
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
  useEffect(() => {
    const timers = shotTimers.current;
    return () => { timers.forEach(clearTimeout); timers.clear(); };
  }, []);

  const elapsed = startedAt === null ? 0 : Math.max(0, now - startedAt);
  const playing = startedAt !== null && elapsed < roundMs;
  const { orbitInput, nativeHandlers } = useOrbitInput(true);
  useEffect(() => {
    if (!playing || startedAt === null) return;
    const secondsLeft = (time: number) => Math.max(0, Math.ceil((roundMs - (time - startedAt)) / 1000));
    const timer = setInterval(() => {
      const currentTime = Date.now();
      setNow(previous => secondsLeft(previous) === secondsLeft(currentTime) ? previous : currentTime);
    }, 100);
    return () => clearInterval(timer);
  }, [playing, startedAt]);

  const score = Math.max(round?.destroyed_ids.length ?? 0, (round?.hits ?? 0).toString(2).replaceAll('0', '').length);
  const confirmed = round?.destroyed_ids ?? NO_DESTROYED_PLANETS;
  const destroyed = useMemo(() => new Set([...confirmed, ...pendingPlanets]), [confirmed, pendingPlanets]);
  const roundId = round?.round_id ?? null;
  const smash = useMemo(() => ({ confirmed, destroyed, shots, roundId }), [confirmed, destroyed, shots, roundId]);
  const smashPlanet = useCallback((diaryId: string) => {
    if (!playing || startedAt === null || Date.now() - startedAt >= roundMs || !round ||
      destroyed.has(diaryId)) return;
    playUiEffect();
    void request({ day: round.day, diary_id: diaryId, round_id: round.round_id });
  }, [playing, startedAt, round, destroyed, request]);
  const close = () => { if (!requestPending.current) onClose(); };
  const nextPlanet = playing
    ? entries.find(entry => !destroyed.has(entry.id))
    : undefined;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <View style={StyleSheet.absoluteFill} {...nativeHandlers}>
        <GameUniverse entries={entries} onStarPress={smashPlanet} sceneKey={`${revision}:star-smash`}
          orbitInput={orbitInput} smash={smash} />
      </View>
      <View pointerEvents="box-none" style={styles.header}>
        <Text pointerEvents="none" accessibilityRole="header" style={styles.title}>{t('별 부수기')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('닫기')} disabled={busy} onPress={close} style={styles.close}>
          <Text style={styles.title}>×</Text>
        </Pressable>
      </View>
      <View pointerEvents="none" style={styles.stats}>
        <Text style={styles.stat}>{t('남은 시간')} {Math.max(0, Math.ceil((roundMs - elapsed) / 1000))}s</Text>
        <Text style={styles.stat}>✦ {score}</Text>
      </View>
      <View pointerEvents={playing ? 'none' : 'box-none'} style={styles.arena}>
        {!playing && <View style={styles.center}>
          <Text style={styles.message}>
            {round?.elapsed_ms === null ? (entries.length
              ? t('20초 동안 내 일기 행성을 눌러 부수세요. 행성 하나당 1코인이에요.')
              : t('먼저 일기를 써서 내 우주에 행성을 만들어 주세요.'))
              : round && !pendingPlanets.size ? t('별 {count}개를 부숴 {count}코인을 받았어요.', { count: score })
                : t('별 부수기 확인 중…')}
          </Text>
          {round?.elapsed_ms === null && entries.length > 0 && <Text style={styles.note}>
            {t('게임에서 부숴도 내 우주의 행성과 일기는 그대로 남아요.')}
          </Text>}
          {round?.elapsed_ms === null && entries.length > 0 && !error && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void request({ start: true })} style={styles.button}>
            <Text style={styles.buttonText}>{t('시작')}</Text>
          </Pressable>}
          {round && round.elapsed_ms !== null && !busy && !pendingPlanets.size && <Pressable accessibilityRole="button" onPress={close} style={styles.button}>
            <Text style={styles.buttonText}>{t('확인')}</Text>
          </Pressable>}
        </View>}
      </View>
      {nextPlanet && <View pointerEvents="box-none" style={styles.keyboardActions}>
        <Pressable accessibilityRole="button" onPress={() => smashPlanet(nextPlanet.id)} style={styles.keyboardAction}>
          <Text style={styles.note}>{t('다음 행성 부수기')}</Text>
        </Pressable>
      </View>}
      {error && <View style={styles.error}>
        <Text accessibilityRole="alert" style={styles.message}>{error}</Text>
        {!playing && <Pressable accessibilityRole="button" disabled={busy || !!pendingPlanets.size} onPress={() => void request()} style={styles.button}>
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
  arena: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', padding: 20, gap: 18, borderWidth: 1, borderColor: '#777c93', backgroundColor: '#0c1020ee' },
  message: { color: '#e9eaf6', textAlign: 'center', fontSize: 16, lineHeight: 24 },
  note: { color: '#b9bdd1', textAlign: 'center', fontSize: 13, lineHeight: 19 },
  keyboardActions: { alignItems: 'flex-end' },
  keyboardAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: '#797e97', borderRadius: 12, backgroundColor: '#0c1020ee' },
  button: { minHeight: 44, justifyContent: 'center', borderRadius: 24, backgroundColor: '#e0e2ef', paddingHorizontal: 24 },
  buttonText: { color: '#141626', fontSize: 16, fontWeight: 'bold' },
  error: { alignItems: 'center', gap: 8, paddingTop: 8 },
});
