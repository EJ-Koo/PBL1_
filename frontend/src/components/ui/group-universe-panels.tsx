import { MotionLayer, MotionSurface } from '@/components/ui/motion';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import type {ReactNode} from 'react';
import { Platform, StyleSheet } from 'react-native';
import {ScrollView} from '@/components/app-scroll-view';
import {Text} from '@/components/app-text';
import {DesignFonts} from '@/constants/ui-design';
import {useLanguage} from '@/lib/language';
import {Avatar} from './group-profile-control';
import {GroupChatChevron,GroupPanelFrame} from './group-universe-decoration';

export function GroupMembersPanel({left,top,width,height,scale:s,code,members,error,onRetry,children,onReadMember,recordsUnavailable=false,onPokeMember,currentUserId,pokeBusy=false,onShareInvite}: {
  left:number;top:number;width:number;height:number;scale:number;code:string;
  members:{user_id:string;nickname:string;bio:string;avatar_url:string|null}[];
  error?:string|null;onRetry?:()=>void;children?:ReactNode;
  pokeBusy?:boolean;currentUserId?:string;onPokeMember?:(member:{user_id:string;nickname:string})=>void;
  onReadMember?:(member:{user_id:string;nickname:string})=>void;recordsUnavailable?:boolean;
  onShareInvite?:()=>void;
}) {
  const {t}=useLanguage();
  return <MotionSurface motion="right" accessibilityViewIsModal testID="group-members-panel" style={{position:'absolute',zIndex:6,left,top,width,height}}>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}><GroupPanelFrame/></View>
    <View style={{flex:1,paddingHorizontal:20*s,paddingTop:18*s,paddingBottom:12*s}}>
      <View style={{alignItems:'center',borderBottomWidth:1,borderColor:'#ffffff60',paddingBottom:13*s,gap:8}}>
        <Text selectable accessibilityLabel={t('방 코드')} style={{color:'#fff',fontFamily:DesignFonts.regular,textAlign:'center',fontSize:15*s}}>{t('코드: {code}',{code})}</Text>
        {onShareInvite && <Pressable testID="group-invite-share" accessibilityRole="button" onPress={onShareInvite} style={styles.inviteButton}>
          <Text style={styles.memberRecordsText}>{t(Platform.OS === 'web' ? '초대 링크 복사' : '초대 링크 보내기')}</Text>
        </Pressable>}
      </View>
      <ScrollView testID="group-members-scroll" keyboardShouldPersistTaps="handled" style={{flex:1,minHeight:0}}
        contentContainerStyle={{paddingBottom:12*s}}>
        {members.map((member,index)=><View key={member.user_id} style={{paddingVertical:12,gap:8,...(index>0?{borderTopWidth:1,borderColor:'#ffffff60'}:{})}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10*s}}>
            <Avatar uri={member.avatar_url} size={36*s}/>
            <View style={{flex:1,minWidth:0}}>
              <Text style={{color:'#fff',fontSize:Math.max(14,15*s),lineHeight:Math.max(20,22*s)}}>{member.nickname}</Text>
              <Text style={{color:'#f0f0f4',fontSize:Math.max(12,13*s),lineHeight:Math.max(18,19*s)}}>{member.bio||t('한줄소개')}</Text>
            </View>
          </View>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            {onReadMember&&<Pressable accessibilityRole="button" accessibilityLabel={t('{name}님이 작성한 글 보기',{name:member.nickname})}
              testID={`group-member-records-${member.user_id}`} disabled={recordsUnavailable} accessibilityState={{disabled:recordsUnavailable}}
              onPress={()=>onReadMember(member)} style={[styles.memberRecords,{opacity:recordsUnavailable?.45:1}]}>
              <Text style={styles.memberRecordsText}>{t('작성한 글 보기')}</Text>
            </Pressable>}
            {onPokeMember&&member.user_id!==currentUserId&&<Pressable accessibilityRole="button" accessibilityLabel={t('{name}님 콕 찌르기',{name:member.nickname})} onPress={()=>onPokeMember(member)} disabled={pokeBusy} accessibilityState={{disabled:pokeBusy}} style={styles.memberPoke}><Text style={{fontSize:20}}>👆</Text></Pressable>}
          </View>
        </View>)}
        {recordsUnavailable&&<Pressable accessibilityRole="button" onPress={onRetry} style={{minHeight:44,paddingVertical:8}}>
          <Text style={{color:'#ffe2d5',fontSize:12,lineHeight:19}}>{t('작성자 정보를 불러오지 못했어요. 다시 불러오기')}</Text>
        </Pressable>}
        {error&&<Pressable accessibilityRole="button" onPress={onRetry}><Text style={{color:'#ffe2d5',fontSize:11,lineHeight:18,paddingVertical:8}}>{t('추가 정보를 불러오지 못했어요. 다시 시도')}</Text></Pressable>}
        {children}
      </ScrollView>
    </View>
  </MotionSurface>;
}

const styles = StyleSheet.create({
  inviteButton: {
    alignSelf: 'stretch', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6,
    borderWidth: 1, borderColor: '#ffffff80', borderRadius: 6,
  },
  memberRecords: {
    flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 5,
    borderWidth: 1, borderColor: '#ffffff80', borderRadius: 6,
  },
  memberRecordsText: { color: '#fff', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  memberPoke: {
    flexShrink: 0, width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#ffffff80', borderRadius: 6,
  },
});

/** Only presentation; callers supply server or in-memory history and controls. */
export function GroupChatFrame({left,bottom,width,scale,expanded,unread,onToggle,history,error,children,inputFocused=false}: {
  left:number;bottom:number;width:number;scale:number;expanded:boolean;unread:number;onToggle:()=>void;
  history:ReactNode;error?:ReactNode;children:ReactNode;inputFocused?:boolean;
}) {
  const {t}=useLanguage();
  return <View style={{position:'absolute',left,width,bottom}} testID="group-chat">
    <MotionLayer visible={expanded} motion="page">
      {expanded&&<View style={{backgroundColor:'rgba(217,217,217,0.38)'}} testID="group-chat-history">{history}</View>}
    </MotionLayer>
    <Pressable accessibilityRole="button" accessibilityLabel={`${t(expanded?'그룹 채팅 접기':'그룹 채팅 펼치기')}${unread>0?` · ${t('미확인 {count}개',{count:unread})}`:''}`}
      accessibilityState={{expanded}} onPress={onToggle} style={{position:'absolute',right:2,width:32,height:32,alignItems:'center',justifyContent:'center',zIndex:1,top:expanded?0:-32}}>
      <GroupChatChevron expanded={expanded} size={12*scale}/>
      {unread>0&&!expanded&&<View style={{position:'absolute',right:3,top:3,width:5,height:5,borderRadius:3,backgroundColor:'#fff'}}/>}
    </Pressable>
    {error}
    <View testID="group-chat-composer" style={{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:inputFocused?'#b2c9ff':'#eee',backgroundColor:'rgba(0,0,0,0.12)',minHeight:Math.max(44,56*scale)}}>{children}</View>
  </View>;
}
