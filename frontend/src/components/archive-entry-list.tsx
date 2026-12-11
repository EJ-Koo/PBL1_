import { useMemo, useRef, useState } from 'react';
import { Image, Keyboard, Platform, SectionList, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { DictationButton } from '@/components/dictation-button';
import { SearchCalendar } from '@/components/search-calendar';
import { MenuCalendarIcon, MenuSearchIcon } from '@/components/ui/menu-decoration';
import { UIThemePressable as Button, UIThemeView as Panel } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';
import { useSearchableEntries } from '@/hooks/use-searchable-entries';
import type { ArchiveGroup } from '@/lib/archive-galaxy';
import { archiveMonths } from '@/lib/diary-archive';
import { searchEntries, searchMatchLabels, toDateKey } from '@/lib/diary-search';
import { formatDateKey, makeSnippet } from '@/lib/search';
import type { DiaryEntry } from '@/store/diary-context';

export function ArchiveEntryList({ group, accessToken, onOpen }: { group: ArchiveGroup; accessToken: string | null; onOpen: (id: string) => void }) {
  const { entries } = group;
  const [keyword, setKeyword] = useState('');
  const [dateKey, setDateKey] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [oldest, setOldest] = useState(false);
  const list = useRef<SectionList<DiaryEntry>>(null);
  const scrollToStart = () => list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  const markedDays = useMemo(() => new Set(entries.map(entry => toDateKey(entry.createdAt))), [entries]);
  const needsMetadata = entries.some(entry => entry.searchKeywordsPending || entry.planetUnavailable || entry.searchKeywords === undefined);
  const searchable = useSearchableEntries(entries, needsMetadata ? accessToken : null);
  const searching = !!keyword.trim() || dateKey !== null;
  const matches = useMemo(() => searching ? searchEntries(searchable, keyword, dateKey) : entries, [searchable, keyword, dateKey, searching, entries]);
  const sections = useMemo(() => archiveMonths(matches, oldest), [matches, oldest]);
  const changeKeyword = (text: string) => { setKeyword(text); scrollToStart(); };
  const chooseDate = (date: string | null) => { setDateKey(date); setCalendarOpen(false); scrollToStart(); };

  return <Panel style={styles.panel}>
    <View style={styles.filters}>
      <Panel style={[styles.field, styles.keywordField]}>
        <MenuSearchIcon scale={0.8} />
        <TextInput accessibilityLabel="지난 기록 본문, 키워드, 감정 검색" placeholder="본문 · 키워드 · 감정 검색" placeholderTextColor="#979fa9"
          value={keyword} onChangeText={changeKeyword} onSubmitEditing={Keyboard.dismiss} returnKeyType="search" autoCapitalize="none" style={styles.input} />
        <DictationButton value={keyword} onChangeText={changeKeyword} />
        {!!keyword && <Button accessibilityRole="button" accessibilityLabel="검색어 지우기" onPress={() => changeKeyword('')} style={styles.clear}>
          <Text style={styles.clearText}>×</Text></Button>}
      </Panel>
      <Panel style={styles.field}>
        <Button accessibilityRole="button" accessibilityLabel="날짜 검색 달력" accessibilityState={{ expanded: calendarOpen }}
          accessibilityValue={dateKey ? { text: formatDateKey(dateKey) } : undefined}
          onPress={() => { Keyboard.dismiss(); scrollToStart(); setCalendarOpen(open => !open); }} style={styles.dateButton}>
          <MenuCalendarIcon scale={0.68} color="#c8cdd3" /><Text style={styles.dateText}>{dateKey ? dateKey.replaceAll('-', '.') : '날짜 검색'}</Text>
        </Button>
        {dateKey && <Button accessibilityRole="button" accessibilityLabel="날짜 조건 지우기" onPress={() => chooseDate(null)} style={styles.clear}>
          <Text style={styles.clearText}>×</Text></Button>}
      </Panel>
    </View>
    <View style={styles.tools}>
      {searching && <Text accessibilityLiveRegion="polite" style={styles.meta}>검색 결과 {matches.length}개</Text>}
      <View style={styles.sort}>
        {(['최신순', '오래된순'] as const).map((label, i) => <Button key={label} accessibilityRole="button"
          accessibilityState={{ selected: oldest === !!i }} onPress={() => { setOldest(!!i); scrollToStart(); }} style={styles.sortButton}>
          <Text style={[styles.meta, oldest === !!i && styles.selectedSort]}>{label}</Text>
        </Button>)}
      </View>
    </View>
    <SectionList ref={list} sections={sections} keyExtractor={entry => entry.id} stickySectionHeadersEnabled={false} keyboardShouldPersistTaps="handled"
      {...(Platform.OS === 'web' ? { dataSet: { appScrollAxis: 'vertical' } } : {})}
      contentContainerStyle={styles.content} style={{ flex: 1 }}
      ListHeaderComponent={<>
        {calendarOpen && <View style={styles.calendar}><SearchCalendar markedDays={markedDays} selected={dateKey} onSelect={chooseDate}
          monthRange={{ start: group.unlockAt, endExclusive: new Date(group.year, group.quarter * 3, 1).getTime() }} /></View>}
        {!!keyword.trim() && searchable.some(entry => entry.searchKeywordsPending) &&
          <Text style={styles.meta}>일부 기록의 AI 키워드를 준비하고 있어요.</Text>}
      </>}
      ListEmptyComponent={<Text style={styles.empty}>{entries.length ? '조건에 맞는 일기가 없어요.' : '이 계절에 작성한 일기가 없어요.'}</Text>}
      renderSectionHeader={({ section }) => <Panel style={styles.month}><Text accessibilityRole="header" style={styles.monthText}>{section.title}</Text></Panel>}
      renderItem={({ item }) => {
        const date = new Date(item.createdAt);
        const dateText = date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
        const photo = item.photos[0]?.uri ?? item.photoUri;
        const snippet = keyword.trim() ? makeSnippet(item.text, keyword, 32) : null;
        const labels = searchMatchLabels(item, keyword);
        return <Button accessibilityRole="button" accessibilityLabel={`${dateText}, ${item.text || '사진 일기'}`} onPress={() => onOpen(item.id)}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}>
          <View style={[styles.swatch, { backgroundColor: item.color }]} accessibilityLabel={item.planet.primary.label || '행성 색상'} />
          <View style={styles.copy}>
            <Text style={styles.meta}>{dateText}</Text>
            <Text numberOfLines={2} style={styles.preview}>{snippet?.match
              ? <>{snippet.before}<Text style={styles.highlight}>{snippet.match}</Text>{snippet.after}</>
              : item.text.trim() || '사진 일기'}</Text>
            {labels.length > 0 && <Text numberOfLines={1} style={styles.meta}>{labels.map(label => `#${label}`).join('  ')}</Text>}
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
  filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 4 },
  field: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#68707a', backgroundColor: '#0a0c0f' },
  keywordField: { flexBasis: 174, flexGrow: 1, paddingLeft: 10, gap: 7 },
  input: { flex: 1, minWidth: 0, minHeight: 42, paddingVertical: 0, paddingRight: 5, color: '#eef0f2', fontSize: 14 },
  dateButton: { minHeight: 42, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateText: { color: '#eef0f2', fontSize: 13 },
  clear: { minHeight: 42, minWidth: 32, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: '#c8cdd3', fontSize: 20 },
  calendar: { alignSelf: 'flex-end', width: '100%', maxWidth: 380 },
  tools: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  sort: { flexDirection: 'row', marginLeft: 'auto', gap: 14 },
  sortButton: { minHeight: 40, justifyContent: 'center' },
  selectedSort: { color: '#fff', fontFamily: DesignFonts.bold, textDecorationLine: 'underline' },
  month: { paddingVertical: 9, borderBottomWidth: 1, borderColor: '#68707a' },
  monthText: { color: '#e5e8ef', fontSize: 15, fontFamily: DesignFonts.bold, letterSpacing: 1 },
  row: { minHeight: 77, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#343940' },
  swatch: { height: 10, width: 10, borderRadius: 5, borderWidth: StyleSheet.hairlineWidth, borderColor: '#b5bbc5' },
  copy: { flex: 1, gap: 4 },
  meta: { color: '#aeb5bd', fontSize: 12 },
  preview: { color: '#eef0f2', fontSize: 15, lineHeight: 22 },
  highlight: { color: '#fff', fontFamily: DesignFonts.bold },
  thumbnail: { width: 48, height: 48, borderRadius: 3 },
  chevron: { color: '#a5abb4', fontSize: 20 },
  empty: { color: '#b5bbc5', alignSelf: 'center', marginTop: 40 },
});
