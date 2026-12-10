import { useMemo, useState } from 'react';
import { Image, Platform, SectionList, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { UIThemePressable as Button, UIThemeView as Panel } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';
import { archiveMonths } from '@/lib/diary-archive';
import type { DiaryEntry } from '@/store/diary-context';

export function ArchiveEntryList({ entries, onOpen }: { entries: DiaryEntry[]; onOpen: (id: string) => void }) {
  const [oldest, setOldest] = useState(false);
  const sections = useMemo(() => archiveMonths(entries, oldest), [entries, oldest]);
  return <Panel style={styles.panel}>
    <View style={styles.sort}>
      {(['최신순', '오래된순'] as const).map((label, i) => <Button key={label} accessibilityRole="button"
        accessibilityState={{ selected: oldest === !!i }} onPress={() => setOldest(!!i)} style={styles.sortButton}>
        <Text style={[styles.meta, oldest === !!i && styles.selectedSort]}>{label}</Text>
      </Button>)}
    </View>
    <SectionList sections={sections} keyExtractor={entry => entry.id} stickySectionHeadersEnabled={false}
      {...(Platform.OS === 'web' ? { dataSet: { appScrollAxis: 'vertical' } } : {})}
      contentContainerStyle={styles.content} style={{ flex: 1 }}
      ListEmptyComponent={<Text style={styles.empty}>이 계절에 작성한 일기가 없어요.</Text>}
      renderSectionHeader={({ section }) => <Panel style={styles.month}><Text accessibilityRole="header" style={styles.monthText}>{section.title}</Text></Panel>}
      renderItem={({ item }) => {
        const date = new Date(item.createdAt);
        const dateText = date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
        const photo = item.photos[0]?.uri ?? item.photoUri;
        return <Button accessibilityRole="button" accessibilityLabel={`${dateText}, ${item.text || '사진 일기'}`} onPress={() => onOpen(item.id)}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}>
          <View style={[styles.swatch, { backgroundColor: item.color }]} accessibilityLabel={item.planet.primary.label || '행성 색상'} />
          <View style={styles.copy}>
            <Text style={styles.meta}>{dateText}</Text>
            <Text numberOfLines={2} style={styles.preview}>{item.text.trim() || '사진 일기'}</Text>
          </View>
          {photo && <Image source={{ uri: photo }} accessibilityLabel="일기 사진" resizeMode="cover" style={styles.thumbnail} />}
          <Text style={styles.chevron}>›</Text>
        </Button>;
      }} />
  </Panel>;
}

const styles = StyleSheet.create({
  panel: { flex: 1, width: '100%', maxWidth: 800, alignSelf: 'center', paddingHorizontal: 20, backgroundColor: '#000' },
  content: { paddingBottom: 16 },
  sort: { flexDirection: 'row', alignSelf: 'flex-end', gap: 14 },
  sortButton: { minHeight: 40, justifyContent: 'center' },
  selectedSort: { color: '#fff', fontFamily: DesignFonts.bold, textDecorationLine: 'underline' },
  month: { paddingVertical: 9, borderBottomWidth: 1, borderColor: '#68707a' },
  monthText: { color: '#e5e8ef', fontSize: 15, fontFamily: DesignFonts.bold, letterSpacing: 1 },
  row: { minHeight: 77, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#343940' },
  swatch: { height: 10, width: 10, borderRadius: 5, borderWidth: StyleSheet.hairlineWidth, borderColor: '#b5bbc5' },
  copy: { flex: 1, gap: 4 },
  meta: { color: '#aeb5bd', fontSize: 12 },
  preview: { color: '#eef0f2', fontSize: 15, lineHeight: 22 },
  thumbnail: { width: 48, height: 48, borderRadius: 3 },
  chevron: { color: '#a5abb4', fontSize: 20 },
  empty: { color: '#b5bbc5', alignSelf: 'center', marginTop: 40 },
});
