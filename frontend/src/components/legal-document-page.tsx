import { Link, router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView } from '@/components/app-scroll-view';
import { Text } from '@/components/app-text';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import documents from '@/lib/legal-documents.json';

// Render only the small Markdown subset used by our reviewed, bundled documents.
function Inline({ value }: { value: string }) {
  return <>{value.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)]+\)|`[^`]+`)/g).map((part, index) => {
    const link = /^\[([^\]]+)\]\((https:\/\/[^)]+)\)$/.exec(part);
    if (link) return <Link key={index} href={link[2] as `https://${string}`} target="_blank" rel="noopener noreferrer" style={styles.link}>{link[1]}</Link>;
    if (part.startsWith('**')) return <Text key={index} style={styles.bold}>{part.slice(2, -2)}</Text>;
    return part.startsWith('`') ? part.slice(1, -1) : part;
  })}</>;
}

export function LegalLinks() {
  return <View style={styles.links}>
    <Link href="/terms" style={styles.footerLink}>이용약관</Link>
    <Link href="/privacy" style={styles.footerLink}>개인정보 처리방침</Link>
  </View>;
}

export function LegalDocumentPage({ document }: { document: 'terms' | 'privacy' }) {
  const insets = useSafeAreaInsets();
  const blocks = documents[document].trim().split(/\n\s*\n/);
  const close = () => {
    if (router.canGoBack()) router.back(); else router.replace('/');
  };
  return <View style={styles.screen}>
    <View style={[styles.toolbar, { paddingTop: insets.top + 8 }]}>
      <View style={styles.toolbarContent}>
        <Pressable accessibilityRole="button" accessibilityLabel="문서 닫고 돌아가기" style={styles.close} onPress={close}>
          <Text style={styles.link}>닫기 ×</Text>
        </Pressable>
      </View>
    </View>
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}>
      <Pressable accessible={false} focusable={false} style={styles.outside} onPress={close} />
      <View style={styles.panel}>
        <Text style={styles.badge}>검토용 초안 · 시행일 미정</Text>
        {blocks.map((block, index) => {
          if (block.startsWith('|')) {
            const rows = block.split('\n').map(row => row.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim()));
            const [labels, , ...entries] = rows;
            return <View key={index} style={styles.table}>{entries.map((cells, row) => <View key={row} style={styles.card}>
              {cells.map((cell, column) => <View key={column} style={styles.field}>
                <Text style={styles.fieldLabel}>{labels[column]}</Text>
                <Text selectable style={styles.body}><Inline value={cell} /></Text>
              </View>)}
            </View>)}</View>;
          }
          if (block.startsWith('#')) {
            const level = block.match(/^#+/)![0].length;
            return <Text key={index} accessibilityRole="header" selectable style={level === 1 ? styles.title : styles.heading}><Inline value={block.replace(/^#+\s*/, '')} /></Text>;
          }
          return <Text key={index} selectable style={styles.body}><Inline value={block.replace(/^- /gm, '• ')} /></Text>;
        })}
        <View style={styles.footer}><LegalLinks /></View>
      </View>
      <Pressable accessible={false} focusable={false} style={styles.outside} onPress={close} />
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#03040a' },
  scroll: { flexDirection: 'row', alignItems: 'stretch', flexGrow: 1 },
  outside: { flex: 1, minWidth: 16 },
  toolbar: { alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, backgroundColor: '#03040a' },
  toolbarContent: { width: '100%', maxWidth: 860, paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'flex-end' },
  close: { minWidth: 80, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#777c8e' },
  panel: { width: '100%', flexShrink: 1, maxWidth: 860, padding: 20, borderWidth: 1, borderColor: '#777c8e', backgroundColor: '#171920', gap: 20 },
  badge: { color: '#d4d6e0', fontSize: 13, lineHeight: 22 },
  title: { color: '#fff', fontSize: 26, lineHeight: 38, fontWeight: '700' },
  heading: { color: '#fff', fontSize: 20, lineHeight: 30, fontWeight: '700', marginTop: 12 },
  body: { color: '#e4e6ed', fontSize: 16, lineHeight: 28 },
  bold: { fontWeight: '700' },
  link: { color: '#d7e7ff', textDecorationLine: 'underline', fontSize: 16, lineHeight: 26 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24, rowGap: 4 },
  footerLink: { color: '#cbd4e5', textDecorationLine: 'underline', fontSize: 13, lineHeight: 24, paddingVertical: 10 },
  table: { gap: 12 },
  card: { borderWidth: 1, borderColor: '#535866', padding: 16, gap: 12 },
  field: { gap: 3 },
  fieldLabel: { color: '#b6c9e5', fontSize: 13, lineHeight: 22, fontWeight: '700' },
  footer: { borderTopWidth: 1, borderTopColor: '#535866', paddingTop: 16 },
});
