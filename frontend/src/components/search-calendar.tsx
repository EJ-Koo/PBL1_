import { UIThemePressable, UIThemeView } from '@/components/ui-themed';
import { Text } from '@/components/app-text';
// 일기 검색 화면의 날짜 검색용 월 달력. 일기를 쓴 날에는 점을 찍어 표시한다.
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { formatDateKey, toDateKey } from '@/lib/search';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

type Props = {
  markedDays: Set<string>; // 일기를 쓴 날 'YYYY-MM-DD'
  selected: string | null;
  onSelect: (dateKey: string) => void;
  monthRange?: { start: number; endExclusive: number }; // Local month boundaries.
};

export function SearchCalendar({ markedDays, selected, onSelect, monthRange }: Props) {
  const [cursor, setCursor] = useState(() => {
    if (selected) {
      const [year, month] = selected.split('-').map(Number);
      return { year, month: month - 1 };
    }
    const base = new Date(monthRange?.start ?? Date.now());
    return { year: base.getFullYear(), month: base.getMonth() };
  });

  const moveMonth = (delta: number) => {
    setCursor(({ year, month }) => {
      const d = new Date(year, month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const monthStart = new Date(cursor.year, cursor.month, 1);
  const firstWeekday = monthStart.getDay();
  const firstMonth = !!monthRange && monthStart.getTime() <= monthRange.start;
  const lastMonth = !!monthRange && new Date(cursor.year, cursor.month + 1, 1).getTime() >= monthRange.endExclusive;
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  // 오늘 날짜는 달력을 연 시점에 한 번만 계산한다 (렌더링마다 Date.now()를 부르지 않도록).
  const [todayKey] = useState(() => toDateKey(Date.now()));

  // 앞쪽 빈칸 + 날짜를 7칸씩 끊어 주 단위로 만든다.
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  return (
    <UIThemeView style={styles.container}>
      <UIThemeView style={styles.header}>
        <UIThemePressable accessibilityRole="button" accessibilityLabel="이전 달" disabled={firstMonth}
          onPress={() => moveMonth(-1)} hitSlop={10} style={[styles.arrow, firstMonth && styles.disabled]}>
          <Text style={styles.arrowText}>‹</Text>
        </UIThemePressable>
        <Text style={styles.monthText}>
          {cursor.year}년 {cursor.month + 1}월
        </Text>
        <UIThemePressable accessibilityRole="button" accessibilityLabel="다음 달" disabled={lastMonth}
          onPress={() => moveMonth(1)} hitSlop={10} style={[styles.arrow, lastMonth && styles.disabled]}>
          <Text style={styles.arrowText}>›</Text>
        </UIThemePressable>
      </UIThemeView>

      <UIThemeView style={styles.row}>
        {WEEKDAYS.map((w, i) => (
          <Text key={w} style={[styles.weekday, i === 0 && styles.sunday]}>
            {w}
          </Text>
        ))}
      </UIThemeView>

      {weeks.map((week, wi) => (
        <UIThemeView key={wi} style={styles.row}>
          {week.map((day, di) => {
            if (day === null) return <UIThemeView key={di} style={styles.cell} />;
            const key = toDateKey(new Date(cursor.year, cursor.month, day).getTime());
            const isSelected = key === selected;
            const hasDiary = markedDays.has(key);
            return (
              <UIThemePressable key={di} accessibilityRole="button" accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${formatDateKey(key)}${hasDiary ? ', 일기 있음' : ''}`} style={styles.cell} onPress={() => onSelect(key)}>
                <UIThemeView style={[styles.dayCircle, isSelected && styles.daySelected]}>
                  <Text
                    style={[
                      styles.dayText,
                      di === 0 && styles.sunday,
                      key === todayKey && styles.today,
                      isSelected && styles.daySelectedText,
                    ]}
                  >
                    {day}
                  </Text>
                </UIThemeView>
                <UIThemeView style={[styles.dot, !hasDiary && styles.dotHidden]} />
              </UIThemePressable>
            );
          })}
        </UIThemeView>
      ))}
    </UIThemeView>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#15151F',
    borderWidth: 1,
    borderColor: '#33334A',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  arrow: { paddingHorizontal: 10 },
  disabled: { opacity: 0.3 },
  arrowText: { color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
  monthText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row' },
  weekday: {
    flex: 1,
    textAlign: 'center',
    color: '#9C9CC0',
    fontSize: 12,
    paddingVertical: 4,
  },
  sunday: { color: '#F08080' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  dayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { backgroundColor: '#DCDDE1' },
  dayText: { color: '#FFFFFF', fontSize: 14 },
  daySelectedText: { color: '#111111', fontWeight: '700' },
  today: { fontWeight: '800', textDecorationLine: 'underline' },
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#7FB3FF', marginTop: 2 },
  dotHidden: { backgroundColor: 'transparent' },
});
