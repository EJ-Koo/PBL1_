import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, BackHandler, Easing, Image, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/app-text';
import { ScrollView } from '@/components/app-scroll-view';
import { ClusterLabel, GalaxyBackdrop, StarTotal } from '@/components/archive-galaxy-hud';
import { GalaxyModels } from '@/components/archive-galaxy-scene';
import { GraphicsBoundary } from '@/components/graphics-boundary';
import { ArchiveSeason } from '@/components/archive-season';
import { ArchiveHeading } from '@/components/ui/archive-heading';
import { MotionPreference } from '@/components/ui/motion';
import { UIThemePressable as Button, UIThemeView as Panel } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';
import { useArchiveMotion } from '@/hooks/use-archive-motion';
import { ARCHIVE_FLIGHT_MS, ARCHIVE_HANDOFF_END, layoutCluster, type ArchiveGroup, type ArchiveSize } from '@/lib/archive-galaxy';
import { ARCHIVE_QUARTERS, groupArchive } from '@/lib/diary-archive';
import { authSession } from '@/lib/auth-session';
import { goBackSafe } from '@/lib/navigation';
import { useDiary } from '@/store/diary-context';

const dateLabel = (time: number) => new Date(time).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });

function Arrow({ next, disabled, onPress, unit }: { next?: boolean; disabled: boolean; onPress: () => void; unit: string }) {
  return <Button accessibilityRole="button" accessibilityLabel={`${next ? '다음' : '이전'} ${unit}`} disabled={disabled}
    accessibilityState={{ disabled }} onPress={onPress} style={[styles.arrow, disabled && { opacity: 0.28 }]}>
    <Text style={styles.arrowText}>{next ? '▶' : '◀'}</Text>
  </Button>;
}

// The URL is the destination. Retain the outgoing season until the reverse flight
// finishes, and wait for the destination renderer before fading the current scene.
function useArchiveFlight(period: string | undefined, reduced: boolean) {
  const inside = !!period;
  const [retained, setRetained] = useState(period);
  if (period && period !== retained) setRetained(period);
  const [settled, setSettled] = useState<boolean | null>(inside);
  const [flight] = useState(() => new Animated.Value(inside ? 1 : 0));
  const travel = useRef(inside ? 1 : 0);
  const [galaxyReady, setGalaxyReady] = useState(false);
  const [readyPeriod, setReadyPeriod] = useState<string>();
  const onGalaxyReady = useCallback(() => setGalaxyReady(true), []);
  const onSeasonReady = useCallback(() => setReadyPeriod(period ?? retained), [period, retained]);
  const ready = inside ? readyPeriod === period : galaxyReady;
  useLayoutEffect(() => {
    const id = flight.addListener(({ value }) => { travel.current = value; });
    return () => flight.removeListener(id);
  }, [flight]);
  useLayoutEffect(() => {
    const target = inside ? 1 : 0;
    const finish = () => {
      travel.current = target;
      setSettled(inside);
      if (inside) setGalaxyReady(false);
      else { setRetained(undefined); setReadyPeriod(undefined); }
    };
    if (travel.current === target || reduced) { flight.setValue(target); finish(); return; }
    setSettled(null);
    if (!ready) return;
    // A JS-driven value synchronizes native HUD transforms and the Three camera
    // without putting frame-by-frame progress in React state.
    const animation = Animated.timing(flight, { toValue: target, duration: ARCHIVE_FLIGHT_MS * Math.abs(target - travel.current),
      easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    animation.start(({ finished }) => { if (finished) finish(); });
    return () => animation.stop();
  }, [inside, ready, flight, reduced]);
  return { flight, travel, retained: period ?? retained, moving: settled !== inside,
    showGalaxy: !inside || settled !== true, onSeasonReady, onGalaxyReady };
}

function ArchiveExplorer({ groups, year, currentYear, period, onSelect, onYear, header }: {
  groups: ArchiveGroup[]; year: number; currentYear: number; period?: string;
  onSelect: (group: ArchiveGroup) => void; onYear: (year: number) => void;
  header: (seasonTitle?: string, busy?: boolean, flight?: Animated.Value) => React.ReactNode;
}) {
  const reduced = useContext(MotionPreference);
  const focused = useIsFocused();
  const [size, setSize] = useState<ArchiveSize>({ width: 0, height: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const [isAppActive, setAppActive] = useState(AppState.currentState == null || AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);
  const visible = focused && isAppActive;
  const [graphics, setGraphics] = useState(true);
  const onUnavailable = useCallback(() => setGraphics(false), []);
  const { flight, travel, retained, moving, showGalaxy, onSeasonReady, onGalaxyReady } = useArchiveFlight(period, reduced || !graphics);
  const clusters = useMemo(() => groups.map(group => layoutCluster(group, size)), [groups, size]);
  const active = clusters.find(c => c.group.id === retained);
  const quarter = active?.group.quarter ?? 1;
  const season = ARCHIVE_QUARTERS[quarter - 1];
  const previous = groups[quarter - 2], next = groups[quarter];
  const total = groups.reduce((sum, g) => sum + g.entries.length, 0);
  const interactive = !moving && !period;
  const stage = useRef<View>(null);
  const motion = useArchiveMotion(stage, visible && showGalaxy, interactive, reduced, travel);
  const choose = (group?: ArchiveGroup) => {
    if (group && !group.locked && !moving) { setHover(null); onSelect(group); }
  };
  const annualOpacity = flight.interpolate({ inputRange: [0, 0.23, 1], outputRange: [1, 0, 0] });
  useEffect(() => {
    if (showGalaxy && !graphics) onGalaxyReady();
  }, [showGalaxy, graphics, onGalaxyReady]);

  return <>
    {header(active ? `${year} / ${season.label}` : undefined, moving, moving ? flight : undefined)}
    <View ref={stage} style={styles.stage} onLayout={e => {
      const { width, height } = e.nativeEvent.layout;
      // The stack can report a zero-size stage while a diary detail covers it.
      // Keep the season mounted so returning restores the filtered list and camera.
      if (width <= 0 || height <= 0) return;
      setSize(old => old.width === width && old.height === height ? old : { width, height });
    }}>
      {size.width > 0 && size.height > 0 && <>
        {showGalaxy && <>
          <GalaxyBackdrop size={size} clusters={clusters} active={active} flight={flight} hover={hover} reduced={reduced} moving={visible} simplePlanets={!graphics} motion={motion} />
          {graphics && <Animated.View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, {
            opacity: flight.interpolate({ inputRange: [0, 0.12, ARCHIVE_HANDOFF_END, 1], outputRange: [1, 1, 0, 0] }),
          }]}>
            <GraphicsBoundary onUnavailable={onUnavailable}><GalaxyModels size={size} clusters={clusters}
              hover={period ? active?.group.quarter ?? null : hover} active={active} travel={travel} paused={!visible}
              reduced={reduced} onReady={onGalaxyReady} motion={motion} /></GraphicsBoundary>
          </Animated.View>}
        </>}
        {active && <ArchiveSeason key={active.group.id} cluster={active} size={size}
          sceneKey={`archive-${authSession.getRevision()}-${active.group.id}:season`}
          interactive={!!period && !moving} focused={visible} flight={flight} travel={travel} onReady={onSeasonReady} graphics={graphics} onUnavailable={onUnavailable} motion={motion} />}
        {showGalaxy && <Animated.View pointerEvents={interactive ? 'box-none' : 'none'} aria-hidden={!interactive}
          importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { opacity: annualOpacity }]}>
          {clusters.map(cluster => <ClusterLabel key={cluster.group.id} cluster={cluster} size={size} hover={hover} onHover={setHover}
            onSelect={choose} reduced={reduced} motion={motion} />)}
          <View pointerEvents="box-none" style={styles.pickerRow}>
            <Arrow unit="연도" disabled={moving || year <= 100} onPress={() => onYear(year - 1)} />
            <Text accessibilityLiveRegion="polite" style={styles.year}>{year}</Text>
            <Arrow next unit="연도" disabled={moving || year >= currentYear} onPress={() => onYear(year + 1)} />
          </View>
          <StarTotal count={total} narrow={size.width < 700} />
        </Animated.View>}
        {active && <Animated.View pointerEvents={period && !moving ? 'box-none' : 'none'} aria-hidden={!period || moving}
          style={[styles.pickerRow, { opacity: flight.interpolate({ inputRange: [0, 0.74, 1], outputRange: [0, 0, 1] }) }]}>
          <Arrow unit="계절" disabled={!previous || previous.locked || moving} onPress={() => choose(previous)} />
          <View accessible accessibilityLabel={`${season.range}, 기록 ${active.group.entries.length}개`} style={styles.periodInfo}>
            <Text style={styles.range}>{season.range}</Text><Text style={styles.entries}>{active.group.entries.length} ENTRIES</Text>
          </View>
          <Arrow next unit="계절" disabled={!next || next.locked || moving} onPress={() => choose(next)} />
        </Animated.View>}
      </>}
    </View>
  </>;
}

export function DiaryHistory() {
  const { entries, dataLoading, loadError, retryLoad, isLoggedIn } = useDiary();
  const { period, entry: entryId, year } = useLocalSearchParams<{ period?: string; entry?: string; year?: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const available = width - insets.left - insets.right;
  const padding = available >= 700 ? Math.min(80, available * 0.047) : 16;
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') setNow(Date.now()); });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    const date = new Date(now);
    const nextQuarter = new Date(date.getFullYear(), (Math.floor(date.getMonth() / 3) + 1) * 3, 1).getTime();
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, Math.min(86400000, nextQuarter - Date.now())));
    return () => clearTimeout(timer);
  }, [now]);
  const currentYear = new Date(now).getFullYear();
  const requestedYear = Number(period?.split('-Q')[0] ?? year);
  const selectedYear = Number.isInteger(requestedYear) && requestedYear >= 100 && requestedYear <= 9999 ? requestedYear : currentYear;
  const groups = useMemo(() => groupArchive(entries, now, selectedYear), [entries, now, selectedYear]);
  const group = groups.find(item => item.id === period);
  const selected = group?.entries.find(item => item.id === entryId);
  const back = useCallback(() => {
    if (entryId) router.setParams({ year: String(selectedYear), entry: undefined });
    else if (period) router.setParams({ year: String(selectedYear), period: undefined, entry: undefined });
    else goBackSafe();
  }, [entryId, period, selectedYear]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android' || (!period && !entryId)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => sub.remove();
  }, [back, period, entryId]));
  const header = (seasonTitle?: string, busy = false, flight?: Animated.Value) => <View style={{ paddingHorizontal: padding, paddingTop: height < 480 ? 0 : 4 }}>
    <Panel style={styles.topbar}>
      <Button accessibilityRole="button" accessibilityLabel={period && !entryId ? '연간 은하로 돌아가기' : '이전 화면으로'} onPress={back} disabled={busy} style={styles.back}>
        <Text style={[styles.backText, available >= 700 && styles.backTextWide]}>{period && !entryId ? '← GALAXY ARCHIVE' : '‹ 뒤로'}</Text>
      </Button>
      <Text style={styles.telemetry}>STAR2DAY / PERSONAL LOG</Text>
    </Panel>
    <ArchiveHeading width={available - padding * 2} scale={height < 480 ? 0.76 : 1} season={seasonTitle} flight={flight} />
  </View>;
  if (!isLoggedIn) return <Panel style={styles.screen} />;
  const missing = (period && !group) || (entryId && !selected);
  return <Panel style={[styles.screen, Platform.OS === 'web' && height > 0 && { maxHeight: height },
    { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
    {dataLoading || loadError || group?.locked || missing || selected ? <>
      {header(group ? `${group.year} / ${ARCHIVE_QUARTERS[group.quarter - 1].label}` : undefined)}
      {dataLoading ? <ActivityIndicator style={styles.message} color="#fff" accessibilityLabel="기록 불러오는 중" /> :
        loadError ? <Panel style={styles.message}><Text style={styles.text}>{loadError}</Text><Button accessibilityRole="button" onPress={retryLoad} style={styles.back}><Text style={styles.text}>다시 시도</Text></Button></Panel> :
        group?.locked ? <Text style={styles.message}>{dateLabel(group.unlockAt)}부터 열려요.</Text> :
        missing ? <Text style={styles.message}>기록을 찾을 수 없어요. 뒤로 가서 다시 선택해 주세요.</Text> :
        selected && <ScrollView contentContainerStyle={styles.entry}>
          <Text style={styles.date}>{dateLabel(selected.createdAt)}</Text><Text selectable style={styles.body}>{selected.text}</Text>
          {selected.photos.map((photo, i) => <Image key={photo.id} source={{ uri: photo.uri }} accessibilityLabel={`일기 사진 ${i + 1}`} resizeMode="contain" style={styles.photo} />)}
        </ScrollView>}
    </> : <ArchiveExplorer key={`${authSession.getRevision()}:${selectedYear}`} groups={groups} year={selectedYear} currentYear={currentYear} period={period} header={header}
      onSelect={item => router.setParams({ period: item.id, year: String(item.year), entry: undefined })}
      onYear={next => router.setParams({ year: String(next), period: undefined, entry: undefined })} />}
  </Panel>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  stage: { position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: '#000' },
  topbar: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#a4a6ab', marginBottom: 9, columnGap: 10 },
  back: { minHeight: 44, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: 3 },
  backText: { fontSize: 20, color: '#fff', fontFamily: DesignFonts.bold },
  backTextWide: { fontSize: 22 },
  telemetry: { fontSize: 9, letterSpacing: 1.2, color: '#d1d3d8', flexShrink: 1, marginLeft: 'auto', textAlign: 'right' },
  pickerRow: { position: 'absolute', top: 0, alignSelf: 'center', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7 },
  arrow: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 15, color: '#f1f2f5' },
  year: { fontSize: 23, fontFamily: DesignFonts.bold, color: '#f1f2f5', letterSpacing: 2 },
  periodInfo: { alignItems: 'center', gap: 3 },
  range: { color: '#ebedf0', fontSize: 13, letterSpacing: 1.2 },
  entries: { color: '#aeb5c0', fontSize: 9, letterSpacing: 1.5 },
  text: { color: '#eee', fontSize: 15 },
  message: { color: '#ccc', padding: 28, textAlign: 'center', alignItems: 'center' },
  entry: { width: '100%', maxWidth: 800, alignSelf: 'center', padding: 24 },
  date: { color: '#eee', fontSize: 17, fontFamily: DesignFonts.bold, marginBottom: 18 },
  body: { color: '#dddde6', fontSize: 16, lineHeight: 28 },
  photo: { width: '100%', height: 260, marginTop: 18 },
});
