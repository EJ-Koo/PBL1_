import {useEffect,useRef,useState} from 'react';
import {ActivityIndicator,FlatList,KeyboardAvoidingView,Modal,Platform,StyleSheet,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import * as Crypto from 'expo-crypto';
import {UIThemeView as View,UIThemePressable as Pressable} from '@/components/ui-themed';
import {Text,TextInput} from '@/components/app-text';
import {SpaceDialogFrame} from '@/components/ui/space-dialog';
import {useDiary} from '@/store/diary-context';
import {authSession} from '@/lib/auth-session';
import {useLanguage} from '@/lib/language';
import {confirmChoice} from '@/lib/notice';
import {listDiaryComments,sendDiaryComment,deleteDiaryComment,mergeComments,type DiaryComment} from '@/lib/group-comments';
import {chatTimestamp} from '@/lib/group-chat';

export function GroupDiaryComments({groupId,diaryId,diaryText,onClose}:{groupId:string;diaryId:string;diaryText:string;onClose:()=>void}){
 const {accessToken}=useDiary(),{t,language}=useLanguage();
 const revision=authSession.getRevision(),user=authSession.getSnapshot().session?.user_id;
 const [items,setItems]=useState<DiaryComment[]>([]),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
 const [draft,setDraft]=useState(''),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
 const follow=useRef(true);
 const alive=useRef(false),lock=useRef(false),pending=useRef<{body:string;client_id:string}|null>(null),list=useRef<FlatList<DiaryComment>>(null);
 const {height}=useWindowDimensions(),insets=useSafeAreaInsets();
 const current=()=>alive.current&&authSession.getRevision()===revision;
 const failure=(reason:unknown)=>{
  if(!current())return;
  if(reason&&typeof reason==='object'&&'status'in reason&&[401,403,404].includes(Number(reason.status))){setItems([]);setBlocked(true);setMore(false);}
  setError(reason instanceof Error?reason.message:t('답글을 불러오지 못했어요.'));
 };
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  if(Platform.OS!=='web')return;
  // The native Modal is portalled outside the web app. Keep hidden drawers and
  // the diary underneath out of keyboard focus while the reply dialog is open.
  const root=typeof document==='undefined'?null:document.getElementById('root');
  const wasInert=root?.inert;
  if(root)root.inert=true;
  let confirmationEscape=false;
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   // The browser's confirmation owns this Escape, including its keyup: RN Web
   // otherwise handles that keyup as a request to close the underlying Modal.
   if(typeof document!=='undefined'&&document.querySelector('dialog[open]')){confirmationEscape=true;return;}
   event.preventDefault();event.stopImmediatePropagation();onClose();
  };
  const release=(event:KeyboardEvent)=>{if(event.key==='Escape'&&confirmationEscape){confirmationEscape=false;event.stopImmediatePropagation();}};
  window.addEventListener('keydown',escape,true);window.addEventListener('keyup',release,true);
  return()=>{window.removeEventListener('keydown',escape,true);window.removeEventListener('keyup',release,true);if(root)root.inert=wasInert??false;};
 },[onClose]);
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
   if(current()){follow.current=true;setItems(old=>mergeComments(old,[row]));setDraft('');pending.current=null;}}
  catch(reason){failure(reason);}finally{lock.current=false;if(current())setBusy(false);}
 };
 const remove=async(id:string)=>{
  if(lock.current||!accessToken||blocked)return;lock.current=true;setBusy(true);
  try{await deleteDiaryComment(accessToken,groupId,diaryId,id);if(current()){setItems(old=>old.filter(row=>row.id!==id));setError(null);}}
  catch(reason){failure(reason);}finally{lock.current=false;if(current())setBusy(false);}
 };
 return <Modal transparent animationType="none" visible onRequestClose={onClose}>
  <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS==='ios'?'padding':Platform.OS==='android'?'height':undefined}>
   <Pressable accessibilityLabel={t('답글 닫기')} onPress={onClose} style={StyleSheet.absoluteFill}/>
   <View role="dialog" accessibilityLabel={t('일기 답글')} accessibilityViewIsModal style={[styles.panel,{height:Math.min(620,height*.8),marginBottom:Math.max(16,insets.bottom),paddingBottom:16}]}>
    <SpaceDialogFrame ornament={false}/>
    <View style={styles.header}><Text accessibilityRole="header" style={styles.title}>{t('일기 답글')}</Text>
     <Pressable accessibilityRole="button" accessibilityLabel={t('답글 새로고침')} disabled={busy||loading} onPress={()=>{setLoading(true);setAttempt(n=>n+1);}} style={styles.button}><Text style={styles.text}>{t('새로고침')}</Text></Pressable>
     <Pressable accessibilityRole="button" accessibilityLabel={t('답글 닫기')} onPress={onClose} style={styles.button}><Text style={styles.text}>✕</Text></Pressable></View>
    <Text numberOfLines={2} style={styles.preview}>{diaryText}</Text>
    {loading?<ActivityIndicator accessibilityLabel={t('답글을 불러오는 중…')} color="#ddd" style={{flex:1}}/>:<FlatList ref={list} style={{flex:1}} contentContainerStyle={{paddingVertical:12,gap:12}} data={items} keyExtractor={row=>row.id} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>{if(follow.current){follow.current=false;list.current?.scrollToEnd({animated:false});}}}
     ListHeaderComponent={more?<Pressable accessibilityRole="button" disabled={busy} onPress={()=>void older()} style={styles.button}><Text style={styles.text}>{t('이전 답글 더 보기')}</Text></Pressable>:null}
     ListEmptyComponent={<Text style={styles.preview}>{blocked?t('이 일기의 답글을 볼 수 없어요.'):t('첫 답글을 남겨보세요.')}</Text>}
     renderItem={({item})=>{const stamp=chatTimestamp(item.created_at,language);return <View style={styles.comment}>
      <View style={styles.author}><Text style={styles.name}>{item.nickname}</Text><Text style={styles.date}>{stamp.date} {stamp.time}</Text>
       {item.author_id===user&&<Pressable accessibilityRole="button" accessibilityLabel={t('내 답글 삭제')} disabled={busy||blocked} style={styles.delete} onPress={()=>confirmChoice(t('답글 삭제'),t('이 답글을 삭제할까요?'),t('삭제'),()=>{void remove(item.id);})}><Text style={styles.date}>{t('삭제')}</Text></Pressable>}</View>
      <Text selectable style={styles.text}>{item.body}</Text>
     </View>;}}/>}
    {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <TextInput accessibilityLabel={t('답글 입력')} placeholder={t('답글을 남겨주세요.')} placeholderTextColor="#a9abb5" multiline maxLength={1000} value={draft} editable={!busy&&!blocked&&!loading} onChangeText={setDraft} style={styles.input}/>
    <View style={styles.author}><Text style={styles.date}>{draft.length}/1000</Text><Pressable accessibilityRole="button" accessibilityLabel={t('답글 등록')} accessibilityState={{disabled:busy||blocked||loading||!draft.trim()}} disabled={busy||blocked||loading||!draft.trim()} onPress={()=>void send()} style={[styles.send,(busy||blocked||loading||!draft.trim())&&{opacity:.4}]}>
     <Text style={styles.text}>{t(busy?'처리 중…':'답글 등록')}</Text></Pressable></View>
   </View>
  </KeyboardAvoidingView>
 </Modal>;
}
const styles=StyleSheet.create({
 overlay:{flex:1,justifyContent:'flex-end',alignItems:'center',backgroundColor:'rgba(0,0,0,.6)',paddingHorizontal:16},
 panel:{width:'100%',maxWidth:560,paddingHorizontal:24,paddingTop:24,gap:10},header:{flexDirection:'row',alignItems:'center',gap:8},title:{flex:1,color:'#fff',fontSize:21,fontWeight:'bold'},
 text:{color:'#f3f3f6',fontSize:14,lineHeight:22},preview:{color:'#bdbfc9',fontSize:13,lineHeight:20},button:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center'},
 comment:{padding:12,borderWidth:1,borderColor:'#5c5e69',gap:8},author:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8},name:{color:'#fff',fontWeight:'bold',fontSize:14},date:{color:'#babcc7',fontSize:11,lineHeight:17},delete:{marginLeft:'auto',minHeight:32,justifyContent:'center'},
 input:{color:'#fff',backgroundColor:'#15171f',borderWidth:1,borderColor:'#737581',padding:10,fontSize:14,lineHeight:22,minHeight:54,maxHeight:110,textAlignVertical:'top'},
 send:{marginLeft:'auto',borderWidth:1,borderColor:'#bbb',paddingHorizontal:16,minHeight:44,justifyContent:'center'},error:{color:'#ffc3ce',fontSize:12,lineHeight:18},
});
