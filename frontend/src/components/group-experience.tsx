import { MotionLayer } from '@/components/ui/motion';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Share, StyleSheet, useWindowDimensions } from 'react-native';

import { ScrollView } from '@/components/app-scroll-view';
import { Text } from '@/components/app-text';
import { DiaryUniverse } from '@/components/diary-universe';
import { GroupChatDock } from '@/components/group-chat-dock';
import { GroupQuestDrawer } from '@/components/group-quest-drawer';
import { GroupMembersPanel } from '@/components/ui/group-universe-panels';
import { GroupMemberRecordsPanel } from '@/components/ui/group-member-records-panel';
import { groupMemberEntries, memberUnreadIds } from '@/lib/group-member-records';
import { GroupUniverseHeader } from '@/components/ui/group-universe-header';
import { groupUniverseLayout } from '@/lib/group-universe-layout';
import { groupInviteCode, groupInviteUrl } from '@/lib/group-invite';
import { SpaceButton } from '@/components/ui/space-ui';
import { useGroupSocial } from '@/hooks/use-group-social';
import { useGroupConstellation } from '@/hooks/use-group-constellation';
import { groupTopicHealth } from '@/lib/group-topic-health';
import { ConstellationModeToggle, ConstellationPanel, ConstellationPanelFrame } from '@/components/ui/constellation-panel';
import { TOPIC_CONCEPTS } from '@/lib/constellation';
import type { ConstellationRequest } from '@/components/universe-scene';
import { useFontScale } from '@/hooks/use-font-scale';
import { useResponsiveLayout } from '@/hooks/use-responsive-layout';
import type { ApiGroup } from '@/lib/api';
import { authSession } from '@/lib/auth-session';
import { disableGroupPush, enableGroupPush, inspectGroupPush } from '@/lib/group-push';
import * as Crypto from 'expo-crypto';
import { sendGroupPoke } from '@/lib/group-pokes';
import { markDiaryRead } from '@/lib/group-social-api';
import { useLanguage } from '@/lib/language';
import { confirmChoice, showNotice } from '@/lib/notice';
import { groupPushOptIn } from '@/lib/push-device';
import { useDiary, type DiaryEntry } from '@/store/diary-context';

type Props = {
  group: ApiGroup;
  entries: DiaryEntry[];
  loading: boolean;
  error: string | null;
  onReload: () => void;
  onBack: () => void;
  onLeave: () => Promise<void>;
  leaving: boolean;
  selection: { id: string | null; onChange: (id: string | null) => void };
  initialChat?: boolean;
};

export function GroupExperience({ group, entries, loading, error, onReload, onBack, onLeave, leaving, selection, initialChat = false }: Props) {
  const { t } = useLanguage();
  const { accessToken, refreshGroups } = useDiary();
  const inviteCode = groupInviteCode(group.invite_code);
  const shareInvite = async () => {
    if (!inviteCode) {
      void refreshGroups();
      showNotice(t('그룹 초대'), t('초대 코드를 불러오지 못했어요. 잠시 후 다시 눌러주세요.'));
      return;
    }
    const url = groupInviteUrl(inviteCode);
    if (Platform.OS === 'web') {
      try {
        await navigator.clipboard.writeText(url);
        showNotice(t('초대 링크 복사'), t('초대 링크를 복사했어요.'));
      } catch {
        showNotice(t('초대 링크 복사'), `${t('아래 링크를 직접 복사해주세요.')}\n${url}`);
      }
      return;
    }
    try {
      const message = t('오늘의 별일에서 {name} 그룹에 초대했어요.', { name: group.name });
      await Share.share(Platform.OS === 'ios' ? { message, url } : { message: `${message}\n${url}` });
    } catch {
      showNotice(t('초대 링크 보내기'), t('공유 화면을 열지 못했어요. 다시 시도해주세요.'));
    }
  };
  const revision = authSession.getRevision();
  const pushUser = authSession.getSnapshot().session?.user_id;
  const { width, height } = useWindowDimensions();
  const layout = useResponsiveLayout();
  const s = layout.scale;
  const [memberFilter,setMemberFilter]=useState<{id:string;name:string}|null>(null);
  const [centeredDiaryId,setCenteredDiaryId]=useState<string|null>(null);
  const visibleEntries=useMemo(()=>groupMemberEntries(entries,memberFilter?.id??null),[entries,memberFilter]);
  const constellation = useGroupConstellation(visibleEntries,memberFilter?'member':'group');
  const topicHealth = groupTopicHealth(visibleEntries);
  const authorInfoMissing=entries.some(entry=>entry.authorAvailable===false);
  const [chatExpanded, setChatExpanded] = useState(initialChat);
  const hideGroupControls = !!memberFilter || constellation.enabled;
  const hideChat = hideGroupControls || selection.id !== null;
  const chatOpen = chatExpanded && !hideChat;
  const hideModeToggle = selection.id !== null && layout.compact;
  const [poking,setPoking]=useState<string|null>(null);
  const pokeLock=useRef(false),pokeAttempt=useRef<{key:string;id:string}|null>(null);
  const [checkingPush,setCheckingPush]=useState(false);
  const [panel, setPanel] = useState<'members' | 'quest' | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [clearingHighlights, setClearingHighlights] = useState(false);
  const clearHighlightsLock = useRef(false);
  const { data, error: socialError, refresh, forgetUnread } = useGroupSocial(group.id);
  const lastReload = useRef('');
  const alive = useRef(true);
  const escapeRelease=useRef(false);
  useLayoutEffect(()=>{
    if(Platform.OS!=='web')return;
    // The outer group Modal closes on keyup. A child dialog/diary/panel owns
    // the whole Escape gesture, even if it unmounts before that keyup arrives.
    const down=(event:KeyboardEvent)=>{if(event.key==='Escape'&&(selection.id||panel||document.querySelector('dialog[open]')))escapeRelease.current=true;};
    const up=(event:KeyboardEvent)=>{if(event.key==='Escape'&&escapeRelease.current){escapeRelease.current=false;event.stopImmediatePropagation();}};
    window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);
    return()=>{window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);};
  },[selection.id,panel]);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    if(pushUser)void groupPushOptIn(pushUser).then(enabled=>{if(active&&revision===authSession.getRevision())setPushEnabled(enabled);}).catch(()=>{});
    return () => { active = false; };
  }, [pushUser,revision]);
  const currentIds = entries.map(item => item.id).sort().join(',');
  const serverIds = data?.diary_ids?.slice().sort().join(',');
  useEffect(() => {
    if (serverIds === undefined || serverIds === currentIds || loading || lastReload.current === serverIds) return;
    lastReload.current = serverIds;
    onReload();
  }, [serverIds, currentIds, loading, onReload]);
  useEffect(() => {
    if (!panel) return;
    if (Platform.OS === 'web') {
      const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setPanel(null); };
      window.addEventListener('keydown', close);
      return () => window.removeEventListener('keydown', close);
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { setPanel(null); return true; });
    return () => subscription.remove();
  }, [panel]);

  const read = useCallback(async (id: string) => {
    if (!accessToken) return;
    try {
      await markDiaryRead(accessToken, group.id, id);
      if (alive.current && revision === authSession.getRevision()) { forgetUnread(id); setReadError(null); }
    } catch {
      if (alive.current && revision === authSession.getRevision()) setReadError(t('읽음 표시를 저장하지 못했어요. 별을 다시 열어주세요.'));
    }
  }, [accessToken, group.id, revision, forgetUnread, t]);

  const unreadIds = memberUnreadIds(visibleEntries,data?.unread_diary_ids??[]);
  const clearHighlights = async () => {
    if (!accessToken || clearHighlightsLock.current || unreadIds.length === 0) return;
    clearHighlightsLock.current = true;
    setClearingHighlights(true);
    setReadError(null);
    const isCurrent = () => alive.current && revision === authSession.getRevision();
    let failed = false;
    try {
      for (let offset = 0; offset < unreadIds.length && isCurrent(); offset += 5) {
        const results = await Promise.allSettled(unreadIds.slice(offset, offset + 5).map(async id => {
          await markDiaryRead(accessToken, group.id, id);
          if (isCurrent()) forgetUnread(id);
        }));
        if (results.some(result => result.status === 'rejected')) failed = true;
      }
      if (failed && isCurrent()) setReadError(t('일부 새 별 표시를 지우지 못했어요. 다시 눌러주세요.'));
    } finally {
      clearHighlightsLock.current = false;
      if (isCurrent()) setClearingHighlights(false);
    }
  };

  const poke=async(member:{user_id:string;nickname:string})=>{
    if(pokeLock.current||!accessToken||member.user_id===pushUser)return;
    pokeLock.current=true;setPoking(member.user_id);
    const key=`${revision}:${group.id}:${member.user_id}`;
    if(pokeAttempt.current?.key!==key)pokeAttempt.current={key,id:Crypto.randomUUID()};
    try{
      await sendGroupPoke(accessToken,group.id,member.user_id,pokeAttempt.current.id);
      if(alive.current&&revision===authSession.getRevision()){
        pokeAttempt.current=null;
        showNotice(t('콕 찌르기'),t('{name}님에게 콕 찌르기 알림을 요청했어요.',{name:member.nickname}));
      }
    }catch(reason){if(alive.current&&revision===authSession.getRevision())showNotice(t('콕 찌르기'),reason instanceof Error?reason.message:t('알림을 보내지 못했어요. 다시 시도해주세요.'));}
    finally{pokeLock.current=false;if(alive.current&&revision===authSession.getRevision())setPoking(null);}
  };

  const push = async (reconnect=false) => {
    if (pushBusy || !accessToken || !pushUser) return;
    setPushBusy(true);
    try {
      if (pushEnabled&&!reconnect) await disableGroupPush(accessToken, pushUser);
      else await enableGroupPush(accessToken, pushUser);
      if (alive.current && revision === authSession.getRevision()) setPushEnabled(reconnect||!pushEnabled);
    } catch (reason) {
      if (alive.current && revision === authSession.getRevision()) showNotice(t('그룹 알림'), reason instanceof Error ? reason.message : t('알림을 연결하지 못했어요.'));
    } finally { if (alive.current) setPushBusy(false); }
  };

 const checkPush=async()=>{
  if(checkingPush||!accessToken||!pushUser)return;setCheckingPush(true);
  try{
   const status=await inspectGroupPush(accessToken,pushUser);
   if(!alive.current||revision!==authSession.getRevision())return;
   const server=status.server;
   const lines=[t('브라우저/기기 권한: {value}',{value:status.permission}),t('이 기기의 구독: {value}',{value:t(status.subscription?'있음':'없음')}),
    t('서버 등록: {value}',{value:t(server?.registered?'있음':'없음')})];
   if(status.key_matches!==null)lines.push(t('푸시 키 일치: {value}',{value:t(status.key_matches?'일치':'불일치')}));
   if(server)lines.push(t('최근 알림 {count}개 · 대기 {pending} · 처리 중 {sending} · 전달 {sent} · 실패 {failed} · 최대 시도 {attempts}',
    {count:server.recent_notifications,pending:server.pending,sending:server.sending,sent:server.sent,failed:server.failed,attempts:server.max_attempts}));
   if(!status.subscription||!server?.registered||status.key_matches===false)lines.push(t('아래 알림 다시 연결을 누른 뒤 다른 계정으로 새 채팅을 보내주세요.'));
   else if(server.pending>0&&server.max_attempts===0)lines.push(t('worker가 이 기기의 대기열을 처리하지 않았어요. worker의 DB 연결과 실행 로그를 확인해주세요.'));
   else if(server.failed>0||server.pending>0&&server.max_attempts>0)lines.push(t('발송 재시도 또는 실패가 있어요. worker 실행 로그의 Group push failed 코드를 확인해주세요.'));
   else if(server.sent>0)lines.push(t('푸시 서비스에는 전달됐어요. 운영체제 알림 허용과 방해금지 설정을 확인해주세요.'));
   lines.push(t('본인이 보낸 채팅은 본인에게 알림이 오지 않아요. 같은 그룹의 다른 계정으로 새 채팅을 보내 테스트해주세요.'));
   showNotice(t('알림 상태'),lines.join('\n\n'));
  }catch(reason){if(alive.current&&revision===authSession.getRevision())showNotice(t('알림 상태'),reason instanceof Error?reason.message:t('알림 상태를 확인하지 못했어요.'));}
  finally{if(alive.current)setCheckingPush(false);}
 };

  const togglePanel = (next: 'members' | 'quest') => {
    if (panel !== next) {selection.onChange(null);setChatExpanded(false);constellation.setEnabled(false);}
    setPanel(old => old === next ? null : next);
  };
  const members = data?.members ?? group.members.map(item => ({ user_id: item.user_id, nickname: item.nickname ?? t('멤버'), bio: '', avatar_url: null }));
  const fontScale = useFontScale();
  const geometry = groupUniverseLayout(layout,fontScale,height,chatOpen,hideChat);
  const {panelTop,panelWidth,chatWidth,chatLeft,chatBottom,panelHeight,questPanelWidth,toggleBottom,infoBottom,infoWidth,infoLeft}=geometry;
  const constellationScale=layout.wide?s:s*.82;
  const constellationWidth=layout.wide?infoWidth:infoWidth-16;
  const constellationLeft=layout.wide?infoLeft:(width-constellationWidth)/2;
  const compactConstellation = !layout.wide;
  const showTopicReload = visibleEntries.length > topicHealth.classified;
  const topicReloadLabel = t(loading ? '불러오는 중…' : '주제 다시 불러오기');
  const recordsTop=panelTop+(memberFilter?64*s:0);
  const constellationInsets = {
    top: Math.min(.4, (recordsTop + 8) / height),
    bottom: Math.min(.6, (layout.wide ? toggleBottom + 44 : infoBottom + constellation.panelHeight + 12) / height),
    left: layout.wide ? Math.min(.5,(infoLeft + infoWidth + 16) / width) : .04,
    right: .04,
  };
  const constellationRequest: ConstellationRequest | null = constellation.enabled && constellation.template && constellation.members.length === constellation.template.points.length
    ? { template:constellation.template,memberIds:constellation.members.map(e=>e.id),color:TOPIC_CONCEPTS[constellation.topic].color,insets:constellationInsets } : null;
  const selectDiary = (id: string | null) => {
    setCenteredDiaryId(null);
    if (id) {setPanel(null);setChatExpanded(false);constellation.setEnabled(false);}
    selection.onChange(id);
  };
  const changeMember=(member:{user_id:string;nickname:string}|null)=>{
    selection.onChange(null);setCenteredDiaryId(null);setPanel(null);setChatExpanded(false);constellation.setEnabled(false);
    setMemberFilter(member?{id:member.user_id,name:member.nickname}:null);
  };
  const openRecord=(id:string)=>{
    selection.onChange(id);setCenteredDiaryId(id);setPanel(null);setChatExpanded(false);constellation.setEnabled(false);
  };
  const showConstellation=(enabled:boolean)=>{
    selection.onChange(null);setCenteredDiaryId(null);setPanel(null);setChatExpanded(false);constellation.setEnabled(enabled);
  };


  const showMemberRecords = !!memberFilter && !constellation.enabled && !panel && !selection.id && !loading && !error;
  return <View style={styles.screen} testID="group-experience">
    {/* [2026-11-19] 홈 우주처럼 배경 사진(night-sky.png)을 빼고 단색(#000)+3D 배경 별 한 겹만 보이게 함 */}
    <DiaryUniverse groupId={group.id} sceneKey={`${revision}:group-${group.id}`} entries={entries} authorFilter={memberFilter?.id??null} backgroundStarScale={1}
      floatStars={!constellation.enabled}
      popupAnchorMode={centeredDiaryId===selection.id&&centeredDiaryId!==null?'center':'planet'}
      selection={{id:selection.id,onChange:selectDiary}} unreadIds={unreadIds} onDiaryRead={read}
      constellation={constellationRequest} frontViewRequest={constellation.frontViewRequest}
      topicFilter={constellation.enabled && topicHealth.classified > 0 ? constellation.topic : null}
      popupInsets={{ top: recordsTop + 4 * s, bottom: hideModeToggle ? layout.navBottom + 12
        : constellation.enabled ? infoBottom + constellation.panelHeight + 12 : geometry.popupBottom }} />
    {(loading || error || (!memberFilter&&entries.length === 0)) && <View pointerEvents={error ? 'auto' : 'none'} style={styles.empty}>
      <Text style={styles.text}>{error ?? t(loading ? '그룹의 별을 불러오는 중…' : '아직 이 그룹에 공유된 별이 없어요.')}</Text>
      {error && <SpaceButton label={t('다시 불러오기')} onPress={onReload} />}
    </View>}

    <GroupUniverseHeader name={group.name} layout={layout} geometry={geometry} onBack={memberFilter?()=>changeMember(null):onBack}
      onReadAll={()=>void clearHighlights()} onMembers={()=>togglePanel('members')}
      unread={unreadIds.length} busy={clearingHighlights} membersOpen={panel==='members'}/>

    {memberFilter&&!panel&&<View testID="group-member-filter" style={{position:'absolute',top:panelTop,left:layout.chromeLeft+18*s,width:layout.chromeWidth-36*s,minHeight:52*s,flexDirection:'row',alignItems:'center',gap:8*s}}>
      <Text numberOfLines={2} style={{flex:1,color:'#fff',fontSize:Math.max(13,14*s),lineHeight:21*s}}>{t('{name}님의 별 · {count}개',{name:memberFilter.name,count:visibleEntries.length})}</Text>
      <Pressable accessibilityRole="button" onPress={()=>changeMember(null)} style={{minHeight:44,justifyContent:'center',paddingHorizontal:10,borderWidth:1,borderColor:'#ffffff80',borderRadius:6,backgroundColor:'rgba(8,9,16,0.8)'}}>
        <Text style={{color:'#fff',fontSize:12*s,lineHeight:18*s}}>{t('그룹 전체 보기')}</Text>
      </Pressable>
    </View>}

    {!hideModeToggle && <View pointerEvents="box-none" style={{position:'absolute',bottom:toggleBottom,left:layout.chromeLeft,width:layout.chromeWidth,alignItems:'center'}}>
      <ConstellationModeToggle scale={s} active={constellation.enabled} universeLabel={memberFilter?t('멤버의 별'):t('그룹 우주')}
        onChange={showConstellation} />
    </View>}
    <MotionLayer visible={constellation.enabled && !panel} motion="page" style={StyleSheet.absoluteFill}>
    {constellation.enabled && !panel && <View testID="group-constellation-info"
      style={{position:'absolute',left:constellationLeft,bottom:infoBottom,width:constellationWidth,maxHeight:Math.max(64,Math.min(height*.3,246*s,height-recordsTop-infoBottom-12)),padding:4,overflow:'hidden'}}
      onLayout={event=>constellation.setPanelHeight(event.nativeEvent.layout.height)}>
      <ConstellationPanelFrame scale={constellationScale} inset={1.5} stroke="#93939b" />
      <ScrollView nestedScrollEnabled showsVerticalScrollIndicator style={{flexGrow:0,flexShrink:1,minHeight:0,marginRight:Platform.OS==='web'?8:0}}
        testID="group-constellation-scroll">
        <ConstellationPanel scale={constellationScale} drawFrame={false} centerLevelCards wrapTopics={compactConstellation}
          statuses={constellation.statuses} topic={constellation.topic}
          countsAvailable={!(topicHealth.missing>0&&topicHealth.classified===0)}
          templateId={constellation.template?.id??null} members={constellation.members}
          emptyTopicText={topicHealth.emptyText}
          intro={topicHealth.message}
          collapsed={constellation.collapsed} onToggleCollapsed={()=>constellation.setCollapsed(!constellation.collapsed)}
          onSelectTopic={topic=>{selection.onChange(null);constellation.selectTopic(topic);}}
          onSelectTemplate={template=>{selection.onChange(null);constellation.selectTemplate(template.id);}}
          onOpenEntry={selectDiary} onFrontView={constellation.front} />
        {!compactConstellation && showTopicReload && <SpaceButton label={topicReloadLabel} onPress={onReload} disabled={loading} scale={constellationScale} />}
      </ScrollView>
      {compactConstellation && showTopicReload && !constellation.collapsed && (
        <View testID="group-constellation-footer" style={{flexShrink:0,paddingHorizontal:14*constellationScale,paddingVertical:6}}>
          <SpaceButton compact label={topicReloadLabel} onPress={onReload} disabled={loading} scale={constellationScale} />
        </View>
      )}
    </View>}
    </MotionLayer>
    <MotionLayer visible={showMemberRecords} motion="page" style={StyleSheet.absoluteFill}>
    {showMemberRecords && <GroupMemberRecordsPanel entries={visibleEntries} name={memberFilter.name}
      left={infoLeft} bottom={infoBottom} width={infoWidth} maxHeight={geometry.memberRecordsMaxHeight} scale={s}
      onOpen={openRecord}/>}
    </MotionLayer>

    {readError && <Text accessibilityRole="alert" style={[styles.readError, { top: panelTop }]}>{readError}</Text>}
    {!hideGroupControls && <GroupChatDock key={group.id} groupId={group.id} visible={!hideChat} bottom={chatBottom} left={chatLeft} width={chatWidth} scale={s}
      unread={data?.chat_unread_count ?? 0} onRead={refresh} initialExpanded={initialChat} expanded={chatOpen} onExpandedChange={expanded=>{if(expanded){selection.onChange(null);setPanel(null);constellation.setEnabled(false);}setChatExpanded(expanded);}} />}

    <MotionLayer visible={panel === 'members'} style={styles.backdrop}>
    {panel === 'members' && <>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel={t('그룹 패널 닫기')} onPress={() => setPanel(null)} />
      <GroupMembersPanel left={layout.chromeLeft+layout.chromeWidth-panelWidth-10*s} top={panelTop}
        width={panelWidth} height={panelHeight} scale={s} code={inviteCode ?? '—'} members={members} error={socialError} onRetry={()=>{refresh();onReload();}}
        onShareInvite={shareInvite}
        onReadMember={changeMember} recordsUnavailable={authorInfoMissing} currentUserId={pushUser} onPokeMember={member=>{void poke(member);}} pokeBusy={poking!==null}>
            <View style={styles.panelActions}>
              <SpaceButton label={t(pushBusy ? '연결 중…' : pushEnabled ? '그룹 알림 끄기' : '그룹 알림 받기')}
                onPress={() => void push()} disabled={pushBusy||checkingPush} scale={s} shape="cut" compact style={[styles.notification,{width:'72%',alignSelf:'center'}]} />
              {pushEnabled&&<>
                <SpaceButton label={t(checkingPush?'확인 중…':'알림 상태 확인')} onPress={()=>void checkPush()} disabled={pushBusy||checkingPush} scale={s} shape="cut" compact style={[styles.notification,{width:'72%',alignSelf:'center'}]}/>
                <SpaceButton label={t('알림 다시 연결')} onPress={()=>void push(true)} disabled={pushBusy||checkingPush} scale={s} shape="cut" compact style={[styles.notification,{width:'72%',alignSelf:'center'}]}/>
              </>}
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: leaving }} disabled={leaving} style={styles.leave}
                onPress={() => confirmChoice(t('그룹 나가기'), t('이 그룹의 공유 우주와 채팅에서 나갈까요?'), t('나가기'), () => { void onLeave(); })}>
                <Text style={styles.leaveText}>{t(leaving ? '나가는 중…' : '그룹 나가기')}</Text>
              </Pressable>
            </View>
      </GroupMembersPanel>
    </>}
    </MotionLayer>
    {!hideGroupControls && !selection.id && panel !== 'members' && <GroupQuestDrawer open={panel === 'quest'} scale={s} top={panelTop}
      right={Math.max(0, width - layout.navLeft - layout.navWidth)} width={questPanelWidth} height={geometry.questPanelHeight}
      quest={data?.quest ?? null} error={socialError} onRetry={refresh}
      onToggle={() => togglePanel('quest')} onClose={() => setPanel(null)} />}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  empty: { position: 'absolute', top: '38%', left: 28, right: 28, alignItems: 'center', gap: 12 },
  text: { color: '#f4f4fa', fontSize: 13, lineHeight: 20 },
  readError: { position: 'absolute', left: 24, right: 24, color: '#ffd3df', fontSize: 11 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 },
  panelActions: { paddingHorizontal: 4, paddingTop: 10, gap: 12 },
  notification: { width: '100%' },
  leave: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: '#c5c5ce', fontSize: 10 },
});
