import {pushDeliveryStatus,type PushDiagnostics} from './group-social-api';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import {Platform} from 'react-native';
import {socialRequest} from './group-social-api';
import {authSession} from './auth-session';
import {forgetPush,pushIdentity,savedPush,savePush,serialPush,revokePushRegistration,groupPushOptIn,saveGroupPushOptIn} from './push-device';

async function getGroupPushToken(projectId: string) {
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return data;
  } catch (error) {
    if (Platform.OS === 'android' && error instanceof Error &&
      /Firebase Messaging instance|Default FirebaseApp is not initialized/i.test(error.message)) {
      throw new Error('이 앱 버전에는 Android 알림 설정이 빠져 있어요. 알림 설정이 포함된 새 APK가 필요해요.', { cause: error });
    }
    throw error;
  }
}

export async function syncPushUser(_user:string|null){}
export function enableGroupPush(token:string,user:string){return serialPush(async()=>{
  if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('groups',{name:'그룹 소식',importance:Notifications.AndroidImportance.DEFAULT});
  const permission=await Notifications.requestPermissionsAsync();
  if(!permission.granted)throw new Error('기기 설정에서 알림 권한을 허용해주세요.');
  const projectId=Constants.expoConfig?.extra?.eas?.projectId??Constants.easConfig?.projectId;
  if(!projectId)throw new Error('모바일 푸시 설정이 아직 준비되지 않았어요.');
  const data=await getGroupPushToken(projectId);
  const value={...await pushIdentity(),platform:'expo' as const,subscription:{token:data},user_id:user};
  await socialRequest(token,'/me/group-push/device','PUT',{...value,enabled:true});await savePush(value);await saveGroupPushOptIn(user,true);
});}
export function restoreGroupPush(token:string,user:string){return serialPush(async()=>{
  const current=authSession.getSnapshot();
  if(!current.ready||current.session?.user_id!==user)return;
  let saved=await savedPush();
  const opted=await groupPushOptIn(user);
  if(saved&&(saved.user_id!==user||saved.enabled===false||!opted)){
    await saveGroupPushOptIn(saved.user_id,await groupPushOptIn(saved.user_id));
    await savePush({...saved,enabled:false});await revokePushRegistration(saved);await forgetPush();saved=null;
  }
  if(!opted)return;
  await saveGroupPushOptIn(user,true);
  const permission=await Notifications.getPermissionsAsync();if(!permission.granted)return;
  const projectId=Constants.expoConfig?.extra?.eas?.projectId??Constants.easConfig?.projectId;
  if(!projectId)return;
  const data=await getGroupPushToken(projectId);
  const value={...await pushIdentity(),platform:'expo' as const,subscription:{token:data},user_id:user};
  await socialRequest(token,'/me/group-push/device','PUT',{...value,enabled:true});await savePush(value);
});}
export function disableGroupPush(_token:string,user:string){return serialPush(async()=>{
  const active=authSession.getSnapshot().session?.user_id;
  if(active&&active!==user)return;
  await saveGroupPushOptIn(user,false);
  const saved=await savedPush();if(!saved||saved.user_id!==user)return;
  await savePush({...saved,enabled:false});
  await revokePushRegistration(saved);await forgetPush();
});}
export function listenGroupPush(onOpen:(data:Record<string,unknown>)=>void){
  const open=async(response:Notifications.NotificationResponse)=>{
    const data=response.notification.request.content.data;
    const saved=await savedPush();
    const receiver=authSession.getSnapshot().session?.user_id??saved?.user_id;
    if(saved?.enabled!==false&&data&&data.user_id===receiver)onOpen(data);
  };
  Notifications.setNotificationHandler({handleNotification:async(notification)=>{
    const target=notification.request.content.data?.user_id;
    const saved=await savedPush();
    const receiver=authSession.getSnapshot().session?.user_id??saved?.user_id;
    const show=saved?.enabled!==false&&!!target&&target===receiver;
    return{shouldShowBanner:show,shouldShowList:show,shouldPlaySound:show,shouldSetBadge:false};
  }});
  const sub=Notifications.addNotificationResponseReceivedListener(open);
  void Notifications.getLastNotificationResponseAsync().then(value=>{if(value)void open(value);}).catch(()=>{});
  return()=>sub.remove();
}

export async function inspectGroupPush(token:string,user:string):Promise<PushDiagnostics>{
  const saved=await savedPush();
  const permission=await Notifications.getPermissionsAsync();
  return {permission:permission.granted?'granted':'denied',subscription:saved?.user_id===user&&saved.enabled!==false,key_matches:null,
    server:saved?.user_id===user?await pushDeliveryStatus(token,saved.id):null};
}
