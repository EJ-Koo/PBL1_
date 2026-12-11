import { MotionLayer } from '@/components/ui/motion';
import { GroupDiaryComments } from '@/components/group-diary-comments';
import { UIThemeView } from '@/components/ui-themed';
import { useFontScale } from '@/hooks/use-font-scale';
import { router } from 'expo-router';
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { StyleSheet } from 'react-native';
import { PlanetDecorator } from '@/components/planet-decorator';
import { StarDiaryPopup } from '@/components/ui/star-diary-popup';
import { UniverseCanvas, type ConstellationRequest, type PlanetWrapper, type UniverseOverlay } from '@/components/universe-scene';
import { useResponsiveLayout } from '@/hooks/use-responsive-layout';
import { apiReadDiary, type ApiDiary } from '@/lib/api';
import { authSession } from '@/lib/auth-session';
import type { NewStarHighlight } from '@/lib/new-star-highlight';
import type { OrbitInput } from '@/lib/universe-controls';
import { getStarPopupLayout, starPopupMinimumHeight, starPopupWidth, type StarPopupAnchor } from '@/lib/star-popup-layout';
import { useDiary, toEntry, type DiaryEntry } from '@/store/diary-context';

/** fffju's anchored UI, test's exact-ID permission checks, and a shared camera per login. */
export function DiaryUniverse({ entries, sceneKey, groupId, selection, newStar, onNewStarFound, backgroundStarScale = 1, floatStars, orbitInput, renderOverlay, constellation, frontViewRequest, popupInsets, unreadIds, onDiaryRead, topicFilter, authorFilter, popupAnchorMode='planet', wrapPlanet, paused, onReady }: {
  unreadIds?: readonly string[]; onDiaryRead?: (id:string)=>Promise<void>;
  entries: DiaryEntry[]; sceneKey: string; groupId?: string;
  floatStars?: boolean;
  orbitInput?: RefObject<OrbitInput>;
  renderOverlay?: UniverseOverlay;
  selection?: { id: string | null; onChange: (id: string | null) => void };
  newStar?: NewStarHighlight; onNewStarFound?: () => void; backgroundStarScale?: number;
  /** [2026-11-15] 별자리 보기(홈 우주에서만). 없으면 예전과 같다. */
  constellation?: ConstellationRequest | null; frontViewRequest?: number;
  topicFilter?: DiaryEntry['topic'];
  authorFilter?: string | null;
  /** List selection opens the same verified diary popup without moving the camera. */
  popupAnchorMode?: 'planet' | 'center';
  /** Insets inside this canvas when it sits below a separate page header. */
  popupInsets?: { top: number; bottom: number };
  wrapPlanet?: PlanetWrapper;
  paused?: boolean;
  onReady?: () => void;
}) {
  const { isOwnEntry, isEditableToday, accessToken, profile } = useDiary();
  const fontScale = useFontScale();
  const revision = authSession.getRevision();
  const { headerTop, scale, bottomSpace } = useResponsiveLayout();
  const [localId, setLocalId] = useState<string | null>(null);
  const selectedId = selection ? selection.id : localId;
  const updateSelection = selection?.onChange ?? setLocalId;
  const [anchor, setAnchor] = useState<StarPopupAnchor | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [decoratingId, setDecoratingId] = useState<string | null>(null);
  const [commentTarget,setCommentTarget]=useState<{id:string;group:string;revision:number}|null>(null);
  const closeComments=useCallback(()=>setCommentTarget(null),[]);
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ id: string; revision: number; attempt: number; diary?: ApiDiary; error?: string } | null>(null);
  const entry = entries.find(item => item.id === selectedId);
  useEffect(() => {
    if (!groupId || !selectedId || !accessToken) return;
    let alive = true;
    const id = selectedId;
    apiReadDiary(accessToken, id).then(diary => {
      if (alive && authSession.getRevision() === revision) setRead({ id, revision, attempt, diary });
    }).catch(error => {
      if (alive && authSession.getRevision() === revision) setRead({ id, revision, attempt, error: error instanceof Error ? error.message : '일기를 불러오지 못했어요.' });
    });
    return () => { alive = false; };
  }, [groupId, selectedId, accessToken, revision, attempt]);
  const verified = read?.id === selectedId && read.revision === revision && read.attempt === attempt ? read : null;
  const close = useCallback(() => { setRead(null); setCommentTarget(null); updateSelection(null); }, [updateSelection]);
  const select = useCallback((id: string) => {
    setCommentTarget(null);
    setRead(null);
    updateSelection(selectedId === id ? null : id);
    if (id === newStar?.id) onNewStarFound?.();
  }, [selectedId, updateSelection, newStar?.id, onNewStarFound]);
  const resolved = entry && groupId
    ? verified?.diary ? { ...entry, ...toEntry(verified.diary, 0), planet: entry.planet, effect: entry.effect }
      : { ...entry, text: '', photos: [] }
    : entry;
  const topInset=popupInsets?.top??headerTop+84*scale;
  const bottomInset=popupInsets?.bottom??(groupId?20:bottomSpace);
  const popupAnchor:StarPopupAnchor|null=popupAnchorMode==='center'&&entry
    ? {id:entry.id,x:size.width/2,y:topInset+Math.max(0,size.height-topInset-bottomInset)/2,radius:0,visible:size.width>0&&size.height>topInset+bottomInset}
    : anchor;
  const readable = !!popupAnchor && popupAnchor.id === selectedId && popupAnchor.visible && !!getStarPopupLayout(popupAnchor, {
    ...size, minBodyHeight:starPopupMinimumHeight(starPopupWidth(size.width,groupId?'group':'personal'),!!groupId,!!groupId||!!entry&&isOwnEntry(entry.id),fontScale), topInset: popupInsets?.top ?? headerTop + 84 * scale, bottomInset: popupInsets?.bottom ?? (groupId ? 20 : bottomSpace),
  }, groupId ? 'group' : 'personal');
  useEffect(() => {
    // A successful fetch alone is not a read: an off-screen/hidden popup must stay unread.
    if(groupId && readable && verified?.diary && selectedId && onDiaryRead) void onDiaryRead(selectedId);
  },[groupId,readable,verified,selectedId,onDiaryRead]);
  const author = groupId ? {
    nickname: verified?.diary?.author_profile?.nickname || (verified?.diary?.user_id === profile?.user_id ? profile?.nickname : null) || '익명',
    avatarUrl: verified?.diary?.author_profile?.avatar_url,
  } : undefined;
  const owned = !!entry && isOwnEntry(entry.id);
  const commentsOpen=!!commentTarget&&groupId===commentTarget.group&&resolved?.id===commentTarget.id&&!!verified?.diary&&revision===commentTarget.revision;
  return <UIThemeView style={styles.fill} onLayout={event => setSize(event.nativeEvent.layout)}>
    <UniverseCanvas entries={entries} sceneKey={sceneKey} onStarPress={select} newStar={newStar} floatStars={floatStars}
      wrapPlanet={wrapPlanet} paused={paused} onReady={onReady}
      orbitInput={orbitInput} renderOverlay={renderOverlay}
      selectedEntryId={entry?.id} onStarPositionChange={setAnchor} onBackgroundPress={close} backgroundStarScale={backgroundStarScale} unreadIds={unreadIds}
      constellation={constellation} frontViewRequest={frontViewRequest} topicFilter={topicFilter} authorFilter={authorFilter} />
    <MotionLayer visible={!!resolved && (readable || commentsOpen)} style={StyleSheet.absoluteFill}>
    {resolved && popupAnchor?.id === resolved.id && <StarDiaryPopup key={resolved.id} entry={resolved} anchor={popupAnchor}
      groupId={groupId} author={author} viewport={{ ...size, topInset: popupInsets?.top ?? headerTop + 84 * scale, bottomInset: popupInsets?.bottom ?? (groupId ? 20 : bottomSpace) }}
      owned={owned} editable={owned && isEditableToday(resolved.id)} loading={!!groupId && !verified} error={verified?.error}
      onRetry={() => setAttempt(value => value + 1)} onClose={close}
      onComment={groupId&&verified?.diary?()=>setCommentTarget({id:resolved.id,group:groupId,revision}):undefined}
      renderComments={commentsOpen&&groupId?(renderLayout)=><GroupDiaryComments key={`${revision}:${groupId}:${resolved.id}`} groupId={groupId} diaryId={resolved.id} onClose={closeComments} renderLayout={renderLayout}/>:undefined}
      onEdit={() => { close(); router.push(`/write?id=${resolved.id}`); }}
      onDecorate={() => { if (owned) setDecoratingId(resolved.id); }} />}
    </MotionLayer>
    <PlanetDecorator visible={decoratingId !== null} diaryId={decoratingId} onClose={() => setDecoratingId(null)} />
  </UIThemeView>;
}
const styles = StyleSheet.create({ fill: { flex: 1 } });
