import { MotionSurface } from '@/components/ui/motion';
import { UIThemePressable as Pressable, UIThemeView as View, UIThemeCircle as Circle, UIThemePath as Path } from '@/components/ui-themed';
import { useFontScale } from '@/hooks/use-font-scale';
import { useLanguage } from '@/lib/language';
import { ScrollView } from '@/components/app-scroll-view';
import { DiaryHeart } from '@/components/diary-heart';
import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Image, Keyboard, Platform, StatusBar, StyleSheet, type KeyboardEvent as NativeKeyboardEvent } from 'react-native';
import Svg from 'react-native-svg';

import { DesignFonts } from '@/constants/ui-design';
import { Text } from '@/components/app-text';
import { getStarPopupLayout, starPopupMinimumHeight, starPopupWidth, type StarPopupAnchor } from '@/lib/star-popup-layout';
import type { DiaryEntry } from '@/store/diary-context';

type ReplyLayout = (discussion: ReactNode, composer: ReactNode) => ReactNode;

type Props = {
  groupId?: string;
  entry: DiaryEntry;
  anchor: StarPopupAnchor;
  viewport: { width: number; height: number; topInset: number; bottomInset: number };
  editable: boolean;
  owned: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  author?: { nickname: string; avatarUrl?: string | null };
  onClose: () => void;
  onEdit: () => void;
  onDecorate: () => void;
  reaction?: ReactNode;
  onComment?: () => void;
  renderComments?: (layout: ReplyLayout) => ReactNode;
};

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function diaryPopupLayout(anchor: StarPopupAnchor, viewport: Props['viewport'], {
  group, commentsOpen, keyboardTop, minBodyHeight,
}: { group: boolean; commentsOpen: boolean; keyboardTop: number | null; minBodyHeight: number }) {
  const narrow = viewport.width < 600;
  const width = Math.min(
    starPopupWidth(viewport.width, group ? 'group' : 'personal'),
    group ? 360 : 480,
    Math.max(180, viewport.width - (group ? 96 : 64)),
  );

  if (commentsOpen) {
    // Native modal resize and keyboard events describe the same occlusion. Use
    // the earlier bottom edge so edge-to-edge overlays are covered only once.
    const visibleHeight = Math.min(viewport.height, keyboardTop ?? viewport.height);
    const keyboardLayout = keyboardTop !== null || visibleHeight - viewport.topInset - viewport.bottomInset < 260;
    const bottom = visibleHeight - (keyboardLayout ? 8 : Math.max(16, viewport.bottomInset));
    const top = Math.max(16, Math.min(viewport.topInset, bottom - 160));
    const bodyHeight = Math.min(bottom - top, Math.max(304, minBodyHeight));
    if (width < 180 || bodyHeight <= 0) return null;
    return { left: (viewport.width - width) / 2, top, width, bodyHeight, tailHeight: 0,
      tailX: width / 2, tailBaseX: width / 2, above: true };
  }

  const layout = getStarPopupLayout(anchor, { ...viewport, minBodyHeight }, group ? 'group' : 'personal');
  if (!anchor.visible || !layout) return null;
  const bodyHeight = Math.min(layout.bodyHeight, Math.max(group ? 264 : 248, minBodyHeight));
  const left = narrow ? (viewport.width - width) / 2
    : Math.max(group ? 48 : 16, Math.min(viewport.width - width - 16, anchor.x - width / 2));
  const tailX = anchor.x - left;
  return { ...layout, left, width, bodyHeight, tailX, tailBaseX: tailX,
    top: layout.top + (layout.above ? layout.bodyHeight - bodyHeight : 0) };
}

function AuthorAvatar({ author, size }: { author: NonNullable<Props['author']>; size: number }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityRole="image" accessibilityLabel={`${author.nickname} 프로필`} testID="star-diary-avatar">
      {author.avatarUrl && failedUri !== author.avatarUrl ? (
        <Image source={{ uri: author.avatarUrl }} style={styles.avatarPhoto}
          onError={() => setFailedUri(author.avatarUrl ?? null)} />
      ) : (
        <Svg width="100%" height="100%" viewBox="0 0 100 100" testID="star-diary-default-avatar">
          <Circle cx={50} cy={50} r={47} fill="none" stroke="#555" strokeWidth={1} />
          <Circle cx={50} cy={40} r={14} fill="#555" />
          <Path d="M 24 79 C 30 60 70 60 76 79 Q 50 98 24 79 Z" fill="#555" />
        </Svg>
      )}
    </View>
  );
}

export function StarDiaryPopup({ entry, anchor, viewport, editable, owned, loading, error, onRetry, author, onClose, onEdit, onDecorate, groupId, reaction, onComment, renderComments }: Props) {
  const { t } = useLanguage();
  const fontScale = useFontScale();
  const commentsOpen = !!(groupId && renderComments && !loading && !error);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  useEffect(() => {
    if (!commentsOpen) return;
    if (Platform.OS === 'web') return;

    const show = ({ endCoordinates }: NativeKeyboardEvent) => {
      // The full-screen Android dialog can start below the status bar.
      const topInset = Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;
      setKeyboardTop(Math.max(0, endCoordinates.screenY - topInset));
    };
    const hide = () => setKeyboardTop(null);
    const subscriptions = Platform.OS === 'ios' ? [
      Keyboard.addListener('keyboardWillShow', show),
      Keyboard.addListener('keyboardWillChangeFrame', show),
      Keyboard.addListener('keyboardWillHide', hide),
      Keyboard.addListener('keyboardDidHide', hide),
    ] : [Keyboard.addListener('keyboardDidShow', show), Keyboard.addListener('keyboardDidHide', hide)];
    return () => {
      subscriptions.forEach(subscription => subscription.remove());
      setKeyboardTop(null);
    };
  }, [commentsOpen]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const onKeyDown = (event: KeyboardEvent) => {
        if(event.defaultPrevented||event.key!=='Escape')return;
        // Let the native confirmation cancel by default, but keep its Escape
        // from reaching this diary or any other underlying window listener.
        if(document.querySelector('dialog[open]')){event.stopImmediatePropagation();return;}
        onClose();
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const web = Platform.OS === 'web';
  const variant = groupId ? 'group' : 'personal';
  const narrow = viewport.width < 600;
  const nativeCompactHeader = !!author && narrow && !commentsOpen;
  const nativeHeaderHeight = (nativeCompactHeader ? Math.max(52, 34 * fontScale) : 0) + Math.max(52, 34 * fontScale);
  const actionsHeight = !commentsOpen && (owned || groupId) ? (narrow && owned ? 80 : 44) : 0;
  const layout = web
    ? anchor.visible && getStarPopupLayout(anchor, {
        ...viewport,
        minBodyHeight: starPopupMinimumHeight(starPopupWidth(viewport.width, variant), !!author, !!(owned || groupId), fontScale),
      }, variant)
    : diaryPopupLayout(anchor, viewport, {
        group: !!groupId, commentsOpen, keyboardTop: commentsOpen ? keyboardTop : null,
        minBodyHeight: Math.ceil(nativeHeaderHeight + actionsHeight + 60 * fontScale + 16),
      });
  if (!layout) return null;
  const { left, top, width, bodyHeight, tailHeight, tailX, tailBaseX, above } = layout;
  const height = bodyHeight + tailHeight;
  const bodyTop = above ? 1 : tailHeight;
  const bodyBottom = above && tailHeight ? bodyHeight : height - 1;
  const compactHeader = web ? !!author && width < 480 : nativeCompactHeader;
  const avatarSize = web ? Math.min(112, width * 0.28) : commentsOpen ? 48 : Math.min(88, width * 0.3);
  const headerHeight = web
    ? (compactHeader ? Math.max(64, avatarSize * 0.65) + 44 * fontScale : Math.max(76, 44 * fontScale))
    : nativeHeaderHeight;
  const headerFont = Math.min(26,Math.max(18,(width-68)/10));
  const headerText = {fontSize:headerFont,lineHeight:Math.ceil(headerFont*1.3)};
  const compactReply = commentsOpen && !web;
  const corner = groupId && author ? (compactReply ? 32 : 88 * 0.7) : 0;
  const bubbleTailBase = Math.max(corner + 28, Math.min(width - 40, tailBaseX));
  const tailHalf = groupId ? 16 : 26;
  const tail = tailHeight && above
    ? `L ${bubbleTailBase + tailHalf} ${bodyBottom} L ${tailX} ${height - 1} L ${bubbleTailBase - tailHalf} ${bodyBottom}`
    : '';
  const topTail = tailHeight && !above
    ? `L ${bubbleTailBase - tailHalf} ${bodyTop} L ${tailX} 1 L ${bubbleTailBase + tailHalf} ${bodyTop}`
    : '';
  const outline = `M 1 ${bodyTop + corner} L ${1 + corner} ${bodyTop} ${topTail} L ${width - 1} ${bodyTop} L ${width - 1} ${bodyBottom} ${tail} L 1 ${bodyBottom} Z`;
  const date = new Date(entry.createdAt);
  const dateLabel = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}.${WEEKDAYS[date.getDay()]}`;
  const avatarInset = groupId && author && !compactHeader && !compactReply && { marginLeft: Math.max(0, avatarSize - 32) };

  const renderContent = (discussion?: ReactNode) => (
    <ScrollView automaticallyAdjustKeyboardInsets={false} keyboardShouldPersistTaps="handled" style={styles.scroll}
      contentContainerStyle={[styles.content, groupId && styles.groupContent]} nestedScrollEnabled testID="star-diary-content">
      {loading ? (
        <Text style={[styles.text, avatarInset]}>{t("일기를 불러오는 중…")}</Text>
      ) : error ? (
        <View style={[{ gap: 8 }, avatarInset]}>
          <Text style={styles.text}>{error}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="일기 다시 불러오기" onPress={onRetry}>
            <Text style={styles.actionText}>{t("다시 불러오기")}</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={[styles.text, avatarInset]} selectable>
          {entry.text}
        </Text>
      )}
      {!loading && !error && entry.photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.photos} nestedScrollEnabled>
          {entry.photos.map((photo, index) => (
            <Image key={photo.id} source={{ uri: photo.uri }} style={styles.photo} accessibilityLabel={`일기 사진 ${index + 1}`} />
          ))}
        </ScrollView>
      )}
      {discussion}
    </ScrollView>
  );

  // Keep a line of the diary visible even if the multiline composer grows.
  const composerMaxHeight = Math.max(0, bodyHeight - headerHeight - Math.ceil(30 * fontScale) - 10);
  const renderReplyLayout: ReplyLayout = (discussion, composer) => (
    <>
      {renderContent(discussion)}
      <ScrollView automaticallyAdjustKeyboardInsets={false} keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator={false}
        style={[styles.composer, { maxHeight: composerMaxHeight }]} testID="star-diary-reply-composer">
        {composer}
      </ScrollView>
    </>
  );

  return (
    <MotionSurface motion="zoom" pointerEvents="box-none" style={[styles.popup, { left, top, width, height }]} testID="star-diary-popup"
      {...({ dataSet: { starX: anchor.x, starY: anchor.y, starRadius: anchor.radius, tailX, tailY: above ? height - 1 : 1 } } as object)}>
      <Svg width={width + Math.max(0, -tailX + 2) + Math.max(0, tailX - width + 2)} height={height}
        viewBox={`${-Math.max(0, -tailX + 2)} 0 ${width + Math.max(0, -tailX + 2) + Math.max(0, tailX - width + 2)} ${height}`}
        style={{ position: 'absolute', left: -Math.max(0, -tailX + 2), top: 0 }} pointerEvents="none">
        <Path d={outline} fill="#5E5E69" fillOpacity={0.9} stroke={groupId ? '#fff' : '#D9D9D9'} strokeWidth={groupId ? 1.5 : 2} />
      </Svg>
      {author && (
        <View pointerEvents="none" style={{ position: 'absolute', zIndex: 1, left: groupId ? (compactReply ? -16 : -32) : -10, top: (above ? 0 : tailHeight) + (groupId ? 0 : 12) }}>
          <AuthorAvatar key={entry.authorId} author={author} size={avatarSize} />
        </View>
      )}
      <View style={[styles.body, groupId && styles.groupBody, { top: above ? 0 : tailHeight, height: bodyHeight }]}>
        <View style={[styles.header, web && styles.webHeader, compactHeader && styles.compactHeader]}>
          {author && <View style={[styles.headingName,{paddingLeft:Math.max(24,avatarSize-24)},compactHeader&&{width:'100%',flexGrow:0,minHeight:web?Math.max(64,avatarSize*.65):52}]}>
            <Text style={[styles.nickname,headerText]} numberOfLines={1} ellipsizeMode="tail" accessibilityRole="header" testID="star-diary-author">{author.nickname}</Text>
          </View>}
          <View style={[styles.dateControls,(compactHeader||!groupId)&&styles.fullDateControls,!groupId&&{flex:1,marginLeft:0}]}>
            <Text style={[styles.date,{fontSize:Math.round(headerFont*.85),lineHeight:Math.ceil(headerFont*1.15)},compactHeader&&{flex:1},!groupId&&{flex:1,textAlign:'left'}]} numberOfLines={1} accessibilityRole={author?undefined:'header'} testID="star-diary-date">{dateLabel}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("일기 팝업 닫기")} style={styles.close}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>
        </View>
        {commentsOpen ? renderComments(renderReplyLayout) : renderContent()}
        {(owned || groupId) && !commentsOpen && !loading && !error && <View style={[styles.actions, groupId && styles.groupActions]}>
          {groupId && <View style={styles.reactions}>{reaction ?? <DiaryHeart compact key={`${groupId}:${entry.id}`} groupId={groupId} diaryId={entry.id} />}
          {groupId && onComment && <Pressable accessibilityRole="button" accessibilityLabel={t('답글 달기')} onPress={onComment} style={styles.action}><Text style={styles.actionText}>{t('답글 달기')}</Text></Pressable>}</View>}
          {owned && <Pressable onPress={onDecorate} accessibilityRole="button" style={styles.action}>
            <Text style={styles.actionText}>{t("행성 꾸미기")}</Text>
          </Pressable>}
          {editable && (
            <Pressable onPress={onEdit} accessibilityRole="button" style={styles.action}>
              <Text style={styles.actionText}>{t("수정")}</Text>
            </Pressable>
          )}
        </View>}
      </View>
    </MotionSurface>
  );
}

const styles = StyleSheet.create({
  popup: { position: 'absolute' },
  body: { position: 'absolute', left: 1, right: 1, paddingHorizontal: 18 },
  header: { flexShrink:0,flexDirection:'row',alignItems:'center',gap:8,borderBottomWidth:1,borderBottomColor:'#D9D9D9',minHeight:52 },
  webHeader: { minHeight:76 },
  compactHeader: {flexDirection:'column',alignItems:'stretch',gap:0},
  headingName: {flex:1,minWidth:0,justifyContent:'center'},
  dateControls: {flexDirection:'row',alignItems:'center',justifyContent:'flex-end',gap:8,marginLeft:'auto',maxWidth:'65%'},
  fullDateControls: {width:'100%',maxWidth:'100%'},
  nickname: { color:'#fff',fontFamily:DesignFonts.bold,fontSize:26,lineHeight:34 },
  date: { color:'#fff',fontFamily:DesignFonts.regular,fontSize:26,lineHeight:34,textAlign:'right',flexShrink:1 },
  avatar: { borderWidth:2,borderColor:'#fff',backgroundColor:'#000',overflow:'hidden' },
  avatarPhoto: { width:'100%',height:'100%',resizeMode:'cover' },
  close: { flexShrink:0,width:44,height:44,alignItems:'center',justifyContent:'center' },
  closeText: { color:'#eee',fontSize:26,lineHeight:30 },
  scroll: { flex:1,minHeight:0 },
  composer: { flexGrow:0,flexShrink:0,borderTopWidth:1,borderTopColor:'#ffffff70' },
  content: { paddingTop:14,paddingBottom:12,gap:14 },
  text: { color:'#fff',fontSize:20,lineHeight:30 },
  photos: { gap:10,paddingBottom:6 },
  photo: { width:160,height:120,resizeMode:'cover' },
  actions: { flexShrink:0,flexWrap:'wrap',flexDirection:'row',justifyContent:'flex-end',gap:18,minHeight:40 },
  action: { minHeight:40,justifyContent:'center' },
  actionText: { color:'#f2f2f2',fontSize:14,lineHeight:20 },
  groupBody: { paddingHorizontal:10 },
  groupContent: { paddingTop:8,paddingBottom:6,gap:8 },
  groupActions: { gap:10 },
  reactions: { flexGrow:1,flexShrink:1,flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:10 },
});
