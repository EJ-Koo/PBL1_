import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ActivityIndicator,StyleSheet} from 'react-native';
import * as Crypto from 'expo-crypto';
import {UIThemeView as View,UIThemePressable as Pressable} from '@/components/ui-themed';
import {Text,TextInput} from '@/components/app-text';
import {DictationButton} from '@/components/dictation-button';
import {Avatar} from '@/components/ui/group-profile-control';
import {useDiary} from '@/store/diary-context';
import {authSession} from '@/lib/auth-session';
import {useLanguage} from '@/lib/language';
import {confirmChoice} from '@/lib/notice';
import {listDiaryComments,sendDiaryComment,deleteDiaryComment,mergeComments,type DiaryComment} from '@/lib/group-comments';
import {chatTimestamp} from '@/lib/group-chat';

export type DiaryCommentsLayout = (discussion: ReactNode, composer: ReactNode) => ReactNode;

export function GroupDiaryComments({groupId,diaryId,onClose,renderLayout}: {
 groupId: string;
 diaryId: string;
 onClose: () => void;
 renderLayout?: DiaryCommentsLayout;
}){
 const {accessToken,profile}=useDiary(),{t,language}=useLanguage();
 const revision=authSession.getRevision(),user=authSession.getSnapshot().session?.user_id;
 const [items,setItems]=useState<DiaryComment[]>([]),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
 const [draft,setDraft]=useState(''),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
 const alive=useRef(false),lock=useRef(false),pending=useRef<{body:string;client_id:string}|null>(null);
 const current=()=>alive.current&&authSession.getRevision()===revision;
 const failure=(reason:unknown)=>{
  if(!current())return;
  if(reason&&typeof reason==='object'&&'status'in reason&&[401,403,404].includes(Number(reason.status))){setItems([]);setBlocked(true);setMore(false);}
  setError(reason instanceof Error?reason.message:t('답글을 불러오지 못했어요.'));
 };
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  if(!accessToken)return;
  let active=true;
  listDiaryComments(accessToken,groupId,diaryId).then(page=>{
   if(active&&authSession.getRevision()===revision){setItems(page.items);setMore(page.has_more);setBlocked(false);setError(null);setLoading(false);}
  }).catch(reason=>{
   if(!active||authSession.getRevision()!==revision)return;
   if(reason&&[401,403,404].includes(Number(reason.status))){setItems([]);setBlocked(true);setMore(false);}
   setError(reason instanceof Error?reason.message:t('답글을 불러오지 못했어요.'));setLoading(false);
  });
  return()=>{active=false;};
 },[accessToken,groupId,diaryId,revision,attempt,t]);
 const older=async()=>{
  if(lock.current||!accessToken||!items.length)return;lock.current=true;setBusy(true);
  try{const page=await listDiaryComments(accessToken,groupId,diaryId,items[0].id);if(current()){setItems(old=>mergeComments(old,page.items));setMore(page.has_more);setError(null);}}
  catch(reason){failure(reason);}finally{lock.current=false;if(current())setBusy(false);}
 };
 const send=async()=>{
  const body=draft.trim();if(lock.current||loading||blocked||!accessToken||!body||body.length>1000)return;
  lock.current=true;setBusy(true);setError(null);
  if(pending.current?.body!==body)pending.current={body,client_id:Crypto.randomUUID()};
  try{const row=await sendDiaryComment(accessToken,groupId,diaryId,body,pending.current.client_id);
   if(current()){setItems(old=>mergeComments(old,[row]));setDraft('');pending.current=null;}}
  catch(reason){failure(reason);}finally{lock.current=false;if(current())setBusy(false);}
 };
 const remove=async(id:string)=>{
  if(lock.current||!accessToken||blocked)return;lock.current=true;setBusy(true);
  try{await deleteDiaryComment(accessToken,groupId,diaryId,id);if(current()){setItems(old=>old.filter(row=>row.id!==id));setError(null);}}
  catch(reason){failure(reason);}finally{lock.current=false;if(current())setBusy(false);}
 };
 const discussion = <View testID="group-diary-comments" style={styles.section}>
  <View style={styles.header}><Text accessibilityRole="header" style={styles.title}>{t('일기 답글')}</Text>
   <Pressable accessibilityRole="button" accessibilityLabel={t('답글 새로고침')} disabled={busy||loading} onPress={()=>{setLoading(true);setAttempt(n=>n+1);}} style={styles.button}><Text style={styles.small}>{t('새로고침')}</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={t('답글 접기')} onPress={onClose} style={styles.button}><Text style={styles.small}>{t('접기')}</Text></Pressable></View>
  {loading?<ActivityIndicator accessibilityLabel={t('답글을 불러오는 중…')} color="#ddd" style={{paddingVertical:12}}/>:<View testID="diary-comments-list" style={styles.list}>
   {more&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>void older()} style={styles.button}><Text style={styles.small}>{t('이전 답글 더 보기')}</Text></Pressable>}
   {items.map(item=>{const stamp=chatTimestamp(item.created_at,language);const name=item.nickname;return <View key={item.id} testID={`diary-comment-${item.id}`} style={styles.comment}>
    <View accessibilityRole="image" accessibilityLabel={t('{name} 프로필',{name})}><Avatar uri={item.avatar_url??(item.author_id===user?profile?.avatar_url:null)} size={32}/></View>
    <View style={styles.commentBody}><View style={styles.author}><Text style={styles.name}>{name}</Text>
     {item.author_id===user&&<Pressable accessibilityRole="button" accessibilityLabel={t('내 답글 삭제')} disabled={busy||blocked} style={styles.delete} onPress={()=>confirmChoice(t('답글 삭제'),t('이 답글을 삭제할까요?'),t('삭제'),()=>{void remove(item.id);})}><Text style={styles.small}>{t('삭제')}</Text></Pressable>}</View>
     <Text style={styles.date}>{stamp.date} {stamp.time}</Text><Text selectable style={styles.text}>{item.body}</Text></View>
   </View>;})}
  </View>}
 </View>;
 const composer = <View style={styles.composer} testID="diary-comment-composer">
  {error&&<Text accessibilityRole="alert" numberOfLines={2} style={styles.error}>{error}</Text>}
  <TextInput accessibilityLabel={t('답글 입력')} placeholder={t('답글을 남겨주세요.')} placeholderTextColor="#c4c5cd" multiline maxLength={1000} value={draft} editable={!busy&&!blocked&&!loading} onChangeText={setDraft} style={styles.input}/>
  <View style={styles.author}><DictationButton value={draft} onChangeText={setDraft} maxLength={1000} disabled={busy||blocked||loading} /><Text style={styles.date}>{draft.length}/1000</Text><Pressable accessibilityRole="button" accessibilityLabel={t('답글 등록')} accessibilityState={{disabled:busy||blocked||loading||!draft.trim()}} disabled={busy||blocked||loading||!draft.trim()} onPress={()=>void send()} style={[styles.send,(busy||blocked||loading||!draft.trim())&&{opacity:.4}]}>
   <Text style={styles.small}>{t(busy?'처리 중…':'답글 등록')}</Text></Pressable></View>
 </View>;
 return renderLayout ? renderLayout(discussion, composer) : <View>{discussion}{composer}</View>;
}
const styles=StyleSheet.create({
 section:{borderTopWidth:1,borderTopColor:'#ffffff70',paddingTop:10,marginTop:8,gap:10},header:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8},title:{flexGrow:1,color:'#fff',fontSize:16,lineHeight:22},
 composer:{flexShrink:0,gap:3,paddingTop:5,paddingBottom:5},
 list:{gap:10},comment:{flexDirection:'row',alignItems:'flex-start',gap:8,paddingTop:10,borderTopWidth:1,borderTopColor:'#ffffff30'},commentBody:{flex:1,minWidth:0,gap:4},
 text:{color:'#fff',fontSize:14,lineHeight:22},small:{color:'#f0f0f5',fontSize:12,lineHeight:18},button:{minHeight:36,justifyContent:'center',paddingHorizontal:4},
 author:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8},name:{color:'#fff',fontWeight:'bold',fontSize:14,lineHeight:20},date:{color:'#dedee5',fontSize:11,lineHeight:17},delete:{marginLeft:'auto',minHeight:32,justifyContent:'center',paddingHorizontal:4},
 input:{color:'#fff',backgroundColor:'#15171f',borderWidth:1,borderColor:'#a0a1ad',padding:10,fontSize:14,lineHeight:22,minHeight:54,maxHeight:110,textAlignVertical:'top'},
 send:{marginLeft:'auto',borderWidth:1,borderColor:'#ccc',paddingHorizontal:12,minHeight:40,justifyContent:'center'},error:{color:'#ffc3ce',fontSize:12,lineHeight:18},
});
