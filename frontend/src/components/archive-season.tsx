import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { ArrivingPlanet } from '@/components/archive-galaxy-scene';
import { ArchiveEntryList } from '@/components/archive-entry-list';
import { DiaryUniverse } from '@/components/diary-universe';
import { GraphicsBoundary } from '@/components/graphics-boundary';
import { Text } from '@/components/app-text';
import { ConstellationPanel, UniverseModeTabs } from '@/components/ui/constellation-panel';
import { ScrollView } from '@/components/app-scroll-view';
import type { ConstellationRequest, PlanetWrapper } from '@/components/universe-scene';
import type { ArchiveMotion } from '@/hooks/use-archive-motion';
import { ARCHIVE_HANDOFF_END, type ArchiveSize, type GalaxyCluster } from '@/lib/archive-galaxy';
import { apiListPersonalConstellations, type ApiPersonalConstellation } from '@/lib/api';
import { allTopicStatus, personalStatus, selectMembers, selectPersonalMembers, TOPIC_CONCEPTS } from '@/lib/constellation';
import type { DiaryTopic } from '@/lib/special-planet';
import { useDiary } from '@/store/diary-context';

const modes = [
  { id: 'universe', label: '우주 보기' }, { id: 'constellation', label: '별자리 보기' }, { id: 'list', label: '목록 보기' },
] as const;
type Mode = typeof modes[number]['id'];
const openEntry = (id: string) => router.push({ pathname: '/planet/[id]', params: { id } });

export function ArchiveSeason({ cluster, size, sceneKey, interactive, focused, flight, travel, onReady, graphics, onUnavailable, motion }: {
  cluster: GalaxyCluster; size: ArchiveSize; sceneKey: string; interactive: boolean; focused: boolean;
  flight: Animated.Value; travel: RefObject<number>; onReady: () => void; graphics: boolean; onUnavailable: () => void;
  motion: ArchiveMotion;
}) {
  const entries = cluster.group.entries;
  const [mode, setMode] = useState<Mode>('universe');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [topicChoice, setTopicChoice] = useState<DiaryTopic | null>(null);
  const [templateId, setTemplateId] = useState<string | undefined>();
  const [collapsed, setCollapsed] = useState(false);
  const [front, setFront] = useState(0);
  const [panelHeight, setPanelHeight] = useState(0);
  const { accessToken } = useDiary();
  const [personalList, setPersonalList] = useState<ApiPersonalConstellation[]>([]);
  const constellations = graphics && mode === 'constellation';
  useEffect(() => {
    if (!constellations || !accessToken) return;
    let alive = true;
    apiListPersonalConstellations(accessToken).then(items => { if (alive) setPersonalList(items); }).catch(() => {});
    return () => { alive = false; };
  }, [constellations, accessToken]);

  const statuses = useMemo(() => allTopicStatus(entries), [entries]);
  const status = statuses.find(s => s.topic === topicChoice) ?? statuses.reduce((best, s) => s.count > best.count ? s : best);
  const personal = useMemo(() => {
    const data = personalList.find(item => item.topic === status.topic && item.status === 'ready');
    if (!data) return null;
    const ids = new Set(entries.filter(e => e.topic === status.topic).map(e => e.id));
    if (!data.planet_ids.every(id => ids.has(id))) return null;
    const result = personalStatus(status.count, data);
    return result.state === 'ready' ? result : null;
  }, [entries, personalList, status]);
  const template = templateId === undefined ? status.highest : (
    status.levels.find(l => l.unlocked && l.template.id === templateId)?.template ??
    (personal?.template?.id === templateId ? personal.template : null)
  );
  const members = useMemo(() => {
    if (!template || !constellations) return [];
    return template.level === 4 ? selectPersonalMembers(entries, template.topic, personal?.data?.planet_ids ?? [], template.requiredPlanets)
      : selectMembers(entries, template.topic, template.requiredPlanets);
  }, [entries, template, constellations, personal]);
  const wide = size.width >= 800;
  const panelWidth = Math.min(wide ? 345 : 430, size.width - 32);
  const maxPanelHeight = Math.max(80, size.height - 132);
  const constellation = useMemo<ConstellationRequest | null>(() => {
    if (!template || !constellations || members.length !== template.requiredPlanets) return null;
    return { template, memberIds: members.map(e => e.id), color: TOPIC_CONCEPTS[template.topic].color, insets: {
      top: Math.min(0.32, 62 / size.height), bottom: Math.min(0.62, (wide ? 70 : 72 + Math.min(maxPanelHeight, panelHeight)) / size.height),
      left: wide ? (panelWidth + 30) / size.width : 0.04, right: 0.04,
    } };
  }, [constellations, members, template, size, wide, panelWidth, maxPanelHeight, panelHeight]);

  const starts = useMemo(() => new Map(cluster.planets.map(p => [p.entry.id, p])), [cluster]);
  const wrapPlanet = useCallback<PlanetWrapper>((planet, entry, radius) => {
    const start = starts.get(entry.id);
    return start ? <ArrivingPlanet key={entry.id} radius={radius} start={start} cluster={cluster} travel={travel} motion={motion}>{planet}</ArrivingPlanet> : planet;
  }, [starts, cluster, travel, motion]);
  const selectPlanet = useCallback((id: string | null) => {
    if (id && size.height < 360) { openEntry(id); return; }
    setSelectedId(id);
  }, [size.height]);
  const selectMode = (next: Mode) => { setSelectedId(null); setMode(next); };
  const compactScale = Math.min(1.12, Math.max(0.8, size.width / 393));
  const hudOpacity = flight.interpolate({ inputRange: [0, 0.73, 1], outputRange: [0, 0, 1], extrapolate: 'clamp' });

  const entryList = <ArchiveEntryList group={cluster.group} accessToken={accessToken} onOpen={openEntry} />;
  if (!graphics) return <View style={styles.listFallback}>{entryList}</View>;
  return <View style={StyleSheet.absoluteFill} pointerEvents={interactive ? 'box-none' : 'none'} aria-hidden={!interactive}>
    <Animated.View pointerEvents={interactive && mode !== 'list' ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, {
      opacity: flight.interpolate({ inputRange: [0, 0.08, ARCHIVE_HANDOFF_END, 1], outputRange: [0, 0, 1, 1] }),
    }]}>
      <GraphicsBoundary onUnavailable={onUnavailable}><DiaryUniverse entries={entries} sceneKey={sceneKey} selection={{ id: interactive ? selectedId : null, onChange: selectPlanet }}
        paused={!focused || (interactive && mode === 'list')} onReady={onReady} wrapPlanet={wrapPlanet}
        constellation={interactive ? constellation : null} topicFilter={constellations && interactive ? status.topic : null}
        frontViewRequest={front} popupInsets={{ top: 55, bottom: 64 }} /></GraphicsBoundary>
    </Animated.View>
    <Animated.View pointerEvents={interactive ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, { opacity: hudOpacity }]}>
      {mode === 'list' && <View style={styles.list}>{entryList}</View>}
      {mode === 'universe' && entries.length === 0 && !selectedId && <View pointerEvents="none" style={styles.hint}>
        <Text style={styles.hintText}>이 계절에 작성한 일기가 없어요.</Text>
      </View>}
      {constellations && !selectedId && <View style={[styles.panel, { width: panelWidth, maxHeight: maxPanelHeight, left: wide ? 20 : (size.width - panelWidth) / 2 }]}>
        <ScrollView style={{ maxHeight: maxPanelHeight }} showsVerticalScrollIndicator>
          <ConstellationPanel scale={Math.min(1, compactScale)} statuses={statuses} topic={status.topic} templateId={template?.id ?? null}
            members={members} collapsed={collapsed} onToggleCollapsed={() => setCollapsed(v => !v)}
            onSelectTopic={topic => { setTopicChoice(topic); setTemplateId(undefined); }}
            onSelectTemplate={t => setTemplateId(t.id)} onOpenEntry={openEntry} onFrontView={() => setFront(v => v + 1)}
            personal={personal} onLayout={e => setPanelHeight(e.nativeEvent.layout.height)} />
        </ScrollView>
      </View>}
      <View pointerEvents="box-none" style={styles.tabs}>
        <UniverseModeTabs scale={compactScale} items={modes} active={mode} onChange={selectMode} />
      </View>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  tabs: { position: 'absolute', bottom: 14, left: 0, right: 0, alignItems: 'center' },
  panel: { position: 'absolute', bottom: 64, backgroundColor: '#06070be6' },
  list: { position: 'absolute', top: 55, bottom: 60, left: 0, right: 0, backgroundColor: '#000' },
  listFallback: { position: 'absolute', top: 55, bottom: 0, left: 0, right: 0, backgroundColor: '#000' },
  hint: { position: 'absolute', bottom: 63, left: 16, right: 16, alignItems: 'center' },
  hintText: { color: '#b7bdc7', fontSize: 12, textAlign: 'center' },
});
