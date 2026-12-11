import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as groupInvite from '../src/lib/group-invite.ts';

const jsx=(type,props)=>({type,props:props??{}});
function compile(path,require,globals={}){
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
  }).outputText,{exports,require,...globals});return exports;
}
const pureRequire=name=>{throw Error(`Unexpected runtime service: ${name}`);};
const {getResponsiveLayout}=compile('../src/lib/responsive-layout.ts',pureRequire);
const {groupUniverseLayout}=compile('../src/lib/group-universe-layout.ts',pureRequire);
function nodes(node){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(nodes);return [node,...nodes(node.props?.children)];}
const uiRequire=name=>{
  if(name==='@/components/ui-themed')return {UIThemeView:'View',UIThemePressable:'Pressable',UIThemeTouchableOpacity:'TouchableOpacity',UIThemePath:'Path',UIThemeRect:'Rect',UIThemeCircle:'Circle',UIThemeG:'G'};
    if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'Fragment'};
  if(name==='react')return {useState:initial=>[initial,()=>{}],useEffect(){},useRef:initial=>({current:initial}),useCallback:fn=>fn};
  if(name==='react-native')return {View:'View',Pressable:'Pressable',ActivityIndicator:'ActivityIndicator',Image:'Image',Platform:{OS:'web'},StyleSheet:{create:value=>value,absoluteFill:{position:'absolute',top:0,right:0,bottom:0,left:0}}};
  if(name==='@/components/ui/motion')return {MotionLayer:'MotionLayer',MotionSurface:'View'};
  if(name==='@/components/app-text')return {Text:'Text'};
  if(name==='@/components/app-scroll-view')return {ScrollView:'ScrollView'};
  if(name==='@/constants/ui-design')return {DesignFonts:{regular:'font',bold:'font-bold'}};
  if(name==='@/lib/language')return {useLanguage:()=>({t:(value,params={})=>value.replace(/\{(\w+)\}/g,(_,key)=>params[key]??key)})};
  if(name==='@/hooks/use-font-scale')return {useFontScale:()=>1};
  if(name==='./group-profile-control')return {Avatar:'Avatar'};
  if(name==='./group-universe-decoration')return {GroupUniverseHeaderFrame:'GroupUniverseHeaderFrame',GroupUniverseIcon:'GroupUniverseIcon',GroupReadAllIcon:'GroupReadAllIcon',GroupChatChevron:'GroupChatChevron',GroupPanelFrame:'GroupPanelFrame'};
  throw Error(`Shared presentation must not import an account service: ${name}`);
};
const {GroupUniverseHeader}=compile('../src/components/ui/group-universe-header.tsx',uiRequire);
const {GroupChatFrame,GroupMembersPanel}=compile('../src/components/ui/group-universe-panels.tsx',uiRequire);

test('real and practice headers keep back left, read-all and members together right at phone/desktop/font sizes',()=>{
  for(const width of [320,390,768,1440])for(const font of [.8,1,1.2]){
    const layout=getResponsiveLayout(width,900,{top:0,left:0,right:0,bottom:0});
    const geometry=groupUniverseLayout(layout,font,900);
    let back=0,read=0,members=0;
    const tree=GroupUniverseHeader({name:'용사',layout,geometry,onBack:()=>back++,onReadAll:()=>read++,onMembers:()=>members++,unread:2});
    const all=nodes(tree),controls=all.find(node=>node.props.testID==='group-header-controls');
    assert.equal(controls.props.style[0].justifyContent,'space-between');
    assert.equal(controls.props.children[0].props.accessibilityLabel,'그룹으로 돌아가기');
    const right=controls.props.children[1];assert.equal(right.props.testID,'group-header-right-controls');
    assert.equal(right.props.style[0].flexDirection,'row');
    assert.equal(right.props.children[0].props.accessibilityLabel,'모두 읽음');
    assert.equal(right.props.children[1].props.accessibilityLabel,'그룹 멤버 목록');
    controls.props.children[0].props.onPress();right.props.children[0].props.onPress();right.props.children[1].props.onPress();
    assert.deepEqual([back,read,members],[1,1,1]);
    assert.ok(geometry.panelTop>geometry.controlsTop);
    assert.equal(geometry.chatLeft+geometry.chatWidth/2,layout.chromeLeft+layout.chromeWidth/2);
    const disabled=nodes(GroupUniverseHeader({name:'용사',layout,geometry,onBack(){},onReadAll(){},onMembers(){},unread:0})).find(node=>node.props.accessibilityLabel==='모두 읽음');
    assert.equal(disabled.props.disabled,true);
  }
});

test('shared chat preserves collapsed input-only design and invokes only the supplied toggle',()=>{
  let toggles=0;const props={left:20,bottom:24,width:320,scale:1,expanded:false,unread:2,onToggle:()=>toggles++,history:jsx('Messages',{}),children:jsx('Input',{})};
  const closed=GroupChatFrame(props),all=nodes(closed);
  assert.equal(all.some(node=>node.type==='Messages'),false);
  assert.equal(all.some(node=>node.type==='Input'),true);
  all.find(node=>node.props.accessibilityRole==='button').props.onPress();assert.equal(toggles,1);
  const open=nodes(GroupChatFrame({...props,expanded:true}));
  assert.equal(open.some(node=>node.type==='Messages'),true);
  const composer=all.find(node=>node.props.testID==='group-chat-composer');
  const focused=nodes(GroupChatFrame({...props,inputFocused:true})).find(node=>node.props.testID==='group-chat-composer');
  assert.equal(focused.props.style.borderWidth,composer.props.style.borderWidth);
  assert.notEqual(focused.props.style.borderColor,composer.props.style.borderColor);
});

function groupExperienceFixture(OS='web', clipboard, inviteCode='ABCD2345') {
  const layout=getResponsiveLayout(393,360,{top:24,left:0,right:0,bottom:0});
  const state=[], shared=[], notices=[];
  let cursor=0;
  let refreshes=0;
  const {GroupExperience}=compile('../src/components/group-experience.tsx',name=>{
    const specific={
      react:{...uiRequire('react'),useMemo:fn=>fn(),useLayoutEffect(){},useState(initial){
        const index=cursor++;
        if (!(index in state)) state[index]=initial;
        return [state[index], next=>{state[index]=typeof next==='function' ? next(state[index]) : next;}];
      }},
      'react-native':{...uiRequire('react-native'),Platform:{OS},useWindowDimensions:()=>({width:393,height:360}),
        Share:{share:async content=>shared.push(content)}},
      '@/hooks/use-responsive-layout':{useResponsiveLayout:()=>layout},
      '@/hooks/use-group-social':{useGroupSocial:()=>({})},
      '@/hooks/use-group-constellation':{useGroupConstellation:()=>({enabled:false,setEnabled(){}})},
      '@/lib/group-member-records':{groupMemberEntries:entries=>entries,memberUnreadIds:()=>[]},
      '@/lib/group-universe-layout':{groupUniverseLayout},
      '@/lib/group-invite':groupInvite,
      '@/lib/group-topic-health':{groupTopicHealth:()=>({classified:1})},
      '@/lib/auth-session':{authSession:{getRevision:()=>1,getSnapshot:()=>({})}},
      '@/lib/notice':{showNotice:(...args)=>notices.push(args)},
      '@/store/diary-context':{useDiary:()=>({refreshGroups:async()=>{refreshes++;}})},
    };
    if(specific[name])return specific[name];
    try{return uiRequire(name);}catch{return new Proxy({},{get:(_,key)=>key});}
  },{navigator:{clipboard}});
  const props={group:{id:'group',name:'Group',invite_code:inviteCode,members:[]},entries:[{id:'diary'}],loading:false};
  return {shared,notices,get refreshes(){return refreshes;},screen(selected){cursor=0;return nodes(GroupExperience({...props,selection:{id:selected,onChange(){}}}));}};
}

test('an open group diary hides the chat composer and gives the diary more space',()=>{
  const {screen}=groupExperienceFixture();
  const browse=screen(null),read=screen('diary');
  const chat=tree=>tree.find(node=>node.type==='GroupChatDock');
  const popupBottom=tree=>tree.find(node=>node.type==='DiaryUniverse').props.popupInsets.bottom;
  assert.equal(chat(browse).props.visible,true);
  assert.equal(chat(read).props.visible,false);
  assert.equal(chat(read).props.expanded,false);
  assert.ok(popupBottom(read)<popupBottom(browse));
  assert.ok(browse.some(node=>node.type==='ConstellationModeToggle'));
  assert.ok(!read.some(node=>node.type==='ConstellationModeToggle'));
  assert.equal(chat(screen(null)).props.visible,true);
});

test('group invites copy on web, fall back to the address, and use native sharing on phones',async()=>{
  const url='https://star2day.com/?invite=ABCD2345';
  const pressInvite=async fixture=>{
    fixture.screen(null).find(node=>node.type==='GroupUniverseHeader').props.onMembers();
    await fixture.screen(null).find(node=>node.type==='GroupMembersPanel').props.onShareInvite();
  };
  const copied=[];
  const web=groupExperienceFixture('web',{async writeText(value){copied.push(value);}});
  await pressInvite(web);
  assert.deepEqual(copied,[url]);
  assert.equal(web.shared.length,0);
  const denied=groupExperienceFixture('web',{async writeText(){throw new Error('permission denied');}});
  await pressInvite(denied);
  assert.ok(denied.notices[0][1].endsWith(url));
  const android=groupExperienceFixture('android');
  await pressInvite(android);
  assert.ok(android.shared[0].message.endsWith(url));
  const ios=groupExperienceFixture('ios');
  await pressInvite(ios);
  assert.equal(ios.shared[0].url,url);
});

test('the group invite action remains available with a longer or temporarily missing code',async()=>{
  const copied=[];
  const clipboard={async writeText(value){copied.push(value);}};
  const showMembers=fixture=>{
    fixture.screen(null).find(node=>node.type==='GroupUniverseHeader').props.onMembers();
    return fixture.screen(null).find(node=>node.type==='GroupMembersPanel').props;
  };
  const longerCode='LEGACY123456';
  const longer=groupExperienceFixture('web',clipboard,longerCode);
  await showMembers(longer).onShareInvite();
  assert.deepEqual(copied,[groupInvite.groupInviteUrl(longerCode)]);
  const missing=groupExperienceFixture('web',clipboard,null);
  const props=showMembers(missing);
  assert.equal(props.code,'—');
  await props.onShareInvite();
  assert.equal(missing.refreshes,1);
  assert.match(missing.notices[0][1],/초대 코드를 불러오지 못했어요/);
  assert.equal(copied.length,1);
});

test('the group quest drawer leaves room at the bottom of compact and wide screens',()=>{
  for(const [width,height] of [[320,560],[390,780],[1440,900]]) {
    const layout=getResponsiveLayout(width,height,{top:24,left:0,right:0,bottom:24});
    const geometry=groupUniverseLayout(layout,1,height);
    assert.ok(geometry.questPanelHeight>0);
    assert.ok(geometry.questPanelHeight<=height*.55);
    assert.ok(geometry.panelTop+geometry.questPanelHeight<=height-geometry.chatBottom);
  }
});

test('members use the same panel frame, code, avatars and geometry without any server hooks',()=>{
  const tree=GroupMembersPanel({left:600,top:140,width:236,height:488,scale:1,code:'TUTORIAL',members:[{user_id:'practice',nickname:'친구',bio:'안녕',avatar_url:null}]});
  assert.equal(tree.props.style.left,600);assert.equal(tree.props.style.top,140);
  const all=nodes(tree);assert.ok(all.some(node=>node.type==='GroupPanelFrame'));
  assert.ok(all.some(node=>node.type==='Avatar'));
  assert.ok(all.some(node=>node.props.children==='코드: TUTORIAL'));
  assert.ok(!all.some(node=>node.props.testID==='group-invite-share'));
});

test('the members panel labels the invite action for the current platform',()=>{
  for(const [OS, label] of [['web','초대 링크 복사'],['android','초대 링크 보내기'],['ios','초대 링크 보내기']]) {
    const {GroupMembersPanel:Panel}=compile('../src/components/ui/group-universe-panels.tsx',name=>name==='react-native' ? {...uiRequire(name),Platform:{OS}} : uiRequire(name));
    let shared=0;
    const tree=Panel({left:0,top:0,width:236,height:440,scale:1,code:'ABCD2345',members:[],onShareInvite:()=>shared++});
    const button=nodes(tree).find(node=>node.props.testID==='group-invite-share');
    assert.equal(button.props.children.props.children,label);
    button.props.onPress();
    assert.equal(shared,1);
  }
});

test('an invitation routes through login and returns to the group tab with the same code',()=>{
  const url=new URL(groupInvite.groupInviteUrl('ABCD2345'));
  assert.equal(url.origin,'https://star2day.com');
  const code=groupInvite.groupInviteCode(url.searchParams.get('invite'));
  assert.equal(code,'ABCD2345');
  assert.equal(groupInvite.groupInviteCode(['ABCD2345','EFGH6789']),null);
  assert.equal(groupInvite.groupInviteCode('ABCD<script>'),null);
  assert.equal(groupInvite.groupInviteCode('a'.repeat(32)),'A'.repeat(32));
  assert.equal(groupInvite.groupInviteCode('a'.repeat(33)),null);
  const routes=[];
  let page=[], authenticated=false;
  const {SessionGuard}=compile('../src/components/session-guard.tsx',name=>{
    if(name==='expo-router')return {router:{replace:href=>routes.push(href)},useSegments:()=>page,
      useGlobalSearchParams:()=>({invite:'abcd2345'}),useRootNavigationState:()=>({key:'root'})};
    if(name==='react')return {useEffect:effect=>effect()};
    if(name==='@/lib/group-invite')return groupInvite;
    if(name==='@/store/diary-context')return {useDiary:()=>({isLoggedIn:authenticated})};
    return uiRequire(name);
  });
  SessionGuard();
  assert.equal(routes[0].pathname,'/login');
  assert.equal(routes[0].params.invite,code);
  page=['login']; authenticated=true;
  SessionGuard();
  assert.deepEqual(routes[1],{pathname:'/',params:{tab:'group',invite:code}});
});

test('each member record action carries the stable user id and old-server failures disable it',()=>{
  let selected;
  const props={left:0,top:100,width:236,height:488,scale:1,code:'CODE',members:[
    {user_id:'a',nickname:'same',bio:'',avatar_url:null},{user_id:'b',nickname:'same',bio:'',avatar_url:null}],onReadMember:member=>{selected=member.user_id;}};
  const all=nodes(GroupMembersPanel(props));
  all.find(node=>node.props.testID==='group-member-records-b').props.onPress();assert.equal(selected,'b');
  const unavailable=nodes(GroupMembersPanel({...props,recordsUnavailable:true}));
  assert.ok(unavailable.filter(node=>node.props.testID?.startsWith('group-member-records-')).every(node=>node.props.disabled));
});

test('member records show newest shared diaries first with direct reading',()=>{
  const {GroupMemberRecordsPanel}=compile('../src/components/ui/group-member-records-panel.tsx',name=>{
    if(name==='@/lib/special-planet')return {DIARY_TOPICS:[{id:'travel',label:'여행'}]};
    return uiRequire(name);
  });
  let opened;
  const entries=[{id:'old',createdAt:0,topic:'travel',text:'old diary'},{id:'new',createdAt:100,topic:'travel',text:'new diary'}];
  const all=nodes(GroupMemberRecordsPanel({entries,name:'same',left:10,bottom:140,width:320,maxHeight:300,scale:1,onOpen:id=>{opened=id;}}));
  const records=all.filter(node=>node.props.testID?.startsWith('member-record-'));
  assert.deepEqual(records.map(node=>node.props.testID),['member-record-new','member-record-old']);
  records[0].props.onPress();assert.equal(opened,'new');
  assert.deepEqual(entries.map(entry=>entry.id),['old','new']);
});

test('unknown topic metadata is not shown as a real zero count or locked constellation',()=>{
  const {ConstellationPanel}=compile('../src/components/ui/constellation-panel.tsx',name=>{
    if(name==='react-native-svg')return {__esModule:true,default:'Svg',Circle:'Circle',Line:'Line',Path:'Path'};
    if(name==='@/lib/constellation')return {TOPIC_CONCEPTS:{travel:{color:'#fff'}},PERSONAL_STAGES:[]};
    if(name==='@/constants/ui-design')return {DesignFonts:{regular:'font',bold:'font-bold'},DesignPaint:{ink:'#fff'},grayAlpha:()=>'',whiteAlpha:()=>''};
    if(name==='react-native')return {...uiRequire(name),TouchableOpacity:'TouchableOpacity'};
    return uiRequire(name);
  });
  const all=nodes(ConstellationPanel({scale:1,countsAvailable:false,statuses:[{topic:'travel',label:'여행',title:'여행의 기억',count:0,levels:[],next:null}],topic:'travel',templateId:null,members:[],collapsed:false,onToggleCollapsed(){},onSelectTopic(){},onSelectTemplate(){},onOpenEntry(){},emptyTopicText:'주제 정보를 불러오지 못했어요'}));
  assert.ok(all.some(node=>node.props.accessibilityLabel==='여행 주제 정보 확인 필요'));
  assert.ok(!all.some(node=>node.props.testID==='constellation-level-scroll'));
  assert.ok(!all.some(node=>node.props.accessibilityLabel==='여행 일기 0개'));
});

test('practice diary popup overrides API heart while normal group popup retains it',()=>{
  const popupLayout=compile('../src/lib/star-popup-layout.ts',pureRequire);
  const {StarDiaryPopup}=compile('../src/components/ui/star-diary-popup.tsx',name=>{
    if(name==='@/lib/star-popup-layout')return popupLayout;
    if(name==='@/components/diary-heart')return {DiaryHeart:'ApiDiaryHeart'};
    if(name==='react-native-svg')return {__esModule:true,default:'Svg',Circle:'Circle',Path:'Path'};
    return uiRequire(name);
  });
  const props={entry:{id:'practice',authorId:'friend',text:'연습 글',createdAt:0,photos:[]},groupId:'practice-group',
    anchor:{id:'practice',x:450,y:450,radius:12,visible:true},viewport:{width:900,height:900,topInset:130,bottomInset:100},
    owned:false,editable:false,author:{nickname:'친구'},onClose(){},onEdit(){},onDecorate(){}};
  assert.ok(nodes(StarDiaryPopup(props)).some(node=>node.type==='ApiDiaryHeart'));
  for(const width of [320,900]){
    const rendered=nodes(StarDiaryPopup({...props,viewport:{...props.viewport,width}}));
    const outline=rendered.find(node=>node.type==='Path'&&node.props.fill==='#5E5E69').props.d;
    const points=outline.match(/^M 1 ([\d.]+) L ([\d.]+) ([\d.]+)/);
    assert.ok(Math.abs(Number(points[1])-Number(points[3])-88*.7)<.001);
    assert.ok(Math.abs(Number(points[2])-1-88*.7)<.001);
  }

  const practice=nodes(StarDiaryPopup({...props,reaction:jsx('PracticeHeart',{})}));
  assert.ok(practice.some(node=>node.type==='PracticeHeart'));
  assert.ok(!practice.some(node=>node.type==='ApiDiaryHeart'));
  const inline=nodes(StarDiaryPopup({...props,renderComments:layout=>layout(jsx('InlineReplies',{}),jsx('ReplyComposer',{}))}));
  const date=inline.find(node=>node.props.testID==='star-diary-date'),name=inline.find(node=>node.props.testID==='star-diary-author');
  const font=node=>Object.assign({},...[node.props.style].flat()).fontSize;assert.equal(font(date),22);assert.equal(font(name),26);
  const content=inline.find(node=>node.props.testID==='star-diary-content');
  assert.ok(nodes(content).some(node=>node.type==='InlineReplies'));
  const home=nodes(StarDiaryPopup({...props,groupId:undefined,author:undefined}));assert.equal(font(home.find(node=>node.props.testID==='star-diary-date')),22);

  const inset=node=>Object.assign({},...node.props.style).marginLeft;
  const body=nodes(StarDiaryPopup(props)).find(node=>node.props.children===props.entry.text);
  const loading=nodes(StarDiaryPopup({...props,loading:true})).find(node=>node.props.children==='일기를 불러오는 중…');
  const errorContent=nodes(StarDiaryPopup({...props,error:'연결을 확인해주세요.'})).find(node=>Array.isArray(node.props.children)&&node.props.children[0]?.props?.children==='연결을 확인해주세요.');
  assert.ok(inset(body)>0);
  assert.equal(inset(loading),inset(body));
  assert.equal(inset(errorContent),inset(body));
});

test('the diary bubble keeps its original web size and uses the smaller layout in the app',()=>{
  const popupLayout=compile('../src/lib/star-popup-layout.ts',pureRequire);
  const platform={OS:'android'};
  const {StarDiaryPopup}=compile('../src/components/ui/star-diary-popup.tsx',name=>{
    if(name==='@/lib/star-popup-layout')return popupLayout;
    if(name==='@/components/diary-heart')return {DiaryHeart:'ApiDiaryHeart'};
    if(name==='react-native-svg')return {__esModule:true,default:'Svg'};
    if(name==='react-native')return {...uiRequire(name),Platform:platform};
    return uiRequire(name);
  });
  for(const groupId of [undefined,'group'])for(const width of [320,393,1440]){
    const anchor={id:'entry',x:width*.23,y:490,radius:24,visible:true};
    const viewport={width,height:852,topInset:138,bottomInset:48};
    const variant=groupId?'group':'personal';
    const originalWidth=popupLayout.starPopupWidth(width,variant);
    const minBodyHeight=popupLayout.starPopupMinimumHeight(originalWidth,!!groupId,!!groupId);
    const original=popupLayout.getStarPopupLayout(anchor,{...viewport,minBodyHeight},variant);
    const props={groupId,anchor,viewport,author:groupId?{nickname:'친구'}:undefined,
      entry:{id:'entry',text:'일기 내용',createdAt:0,photos:[]},onClose(){},onEdit(){},onDecorate(){}};
    platform.OS='web';
    const webFrame=Object.assign({},...StarDiaryPopup(props).props.style);
    assert.equal(webFrame.width,original.width);
    assert.equal(webFrame.height,original.bodyHeight+original.tailHeight);
    assert.equal(webFrame.left,original.left);
    assert.equal(webFrame.top,original.top);
    platform.OS='android';
    const popup=StarDiaryPopup(props);
    const frame=Object.assign({},...popup.props.style);
    const diary=nodes(popup).find(node=>node.props.children==='일기 내용');
    assert.ok(frame.width<webFrame.width);
    assert.ok(frame.height<webFrame.height);
    assert.equal(Object.assign({},...diary.props.style).fontSize,20);
    if(width<600)assert.equal(frame.left+frame.width/2,width/2);
    assert.equal(frame.left+popup.props.dataSet.tailX,anchor.x);
  }
});

test('Android reply layout keeps the reading area and composer separate through keyboard overlay and resize',()=>{
  const popupLayout=compile('../src/lib/star-popup-layout.ts',pureRequire);
  const keyboardEvents=new Map();
  const effects=[];
  let keyboardTop=null,closed=0;
  const {StarDiaryPopup}=compile('../src/components/ui/star-diary-popup.tsx',name=>{
    if(name==='@/lib/star-popup-layout')return popupLayout;
    if(name==='@/components/diary-heart')return {DiaryHeart:'ApiDiaryHeart'};
    if(name==='react-native-svg')return {__esModule:true,default:'Svg'};
    if(name==='react')return {...uiRequire(name),useState:()=>[keyboardTop,value=>{keyboardTop=value;}],useEffect:fn=>effects.push(fn)};
    if(name==='react-native')return {...uiRequire(name),Platform:{OS:'android'},StatusBar:{currentHeight:24},
      BackHandler:{addEventListener:()=>({remove(){}})},Keyboard:{addListener:(event,fn)=>{
        keyboardEvents.set(event,fn);return {remove:()=>keyboardEvents.delete(event)};
      }}};
    return uiRequire(name);
  });
  const draft=jsx('ReplyInput',{value:'작성 중'});
  const discussion=jsx('Discussion',{});
  const props={groupId:'group',author:{nickname:'친구'},
    entry:{id:'entry',text:'긴 일기'.repeat(300),createdAt:0,photos:[{id:'photo',uri:'test.png'}]},
    anchor:{id:'entry',x:120,y:650,radius:24,visible:false},viewport:{width:393,height:820,topInset:145,bottomInset:24},
    onClose(){closed++;},onEdit(){},onDecorate(){},renderComments:layout=>layout(discussion,draft)};
  const frame=popup=>Object.assign({},...popup.props.style);
  const initial=StarDiaryPopup(props);
  const cleanups=effects.splice(0).map(fn=>fn());
  keyboardEvents.get('keyboardDidShow')({endCoordinates:{screenY:369}});
  const overlay=StarDiaryPopup(props);
  assert.ok(frame(overlay).height<frame(initial).height);
  assert.equal(frame(overlay).top+frame(overlay).height,337);
  const resized=StarDiaryPopup({...props,viewport:{...props.viewport,height:345}});
  assert.deepEqual(frame(resized),frame(overlay));
  const all=nodes(resized);
  const content=all.find(node=>node.props.testID==='star-diary-content');
  const composer=all.find(node=>node.props.testID==='star-diary-reply-composer');
  assert.ok(nodes(content).includes(discussion));
  assert.ok(nodes(content).some(node=>node.props.children===props.entry.text));
  assert.ok(nodes(content).some(node=>node.props.accessibilityLabel==='일기 사진 1'));
  assert.ok(!nodes(content).includes(draft));
  assert.ok(nodes(composer).includes(draft));
  assert.equal(content.props.onLayout,undefined);
  assert.equal(content.props.onContentSizeChange,undefined);
  assert.equal(composer.props.automaticallyAdjustKeyboardInsets,false);
  assert.ok(frame(resized).height-52-Object.assign({},...composer.props.style).maxHeight>=40);
  all.find(node=>node.props.accessibilityLabel==='일기 팝업 닫기').props.onPress();
  assert.equal(closed,1);
  keyboardEvents.get('keyboardDidHide')();
  assert.deepEqual(frame(StarDiaryPopup({...props,viewport:{...props.viewport,height:345}})),frame(resized));
  assert.deepEqual(frame(StarDiaryPopup(props)),frame(initial));
  for(const cleanup of cleanups)cleanup?.();
  assert.equal(keyboardEvents.size,0);
});


test('member poke buttons sit beside records, exclude self and respect busy state',()=>{
 const pokes=[],props={left:0,top:0,width:300,height:500,scale:1,code:'demo',members:[{user_id:'me',nickname:'Me',bio:'',avatar_url:null},{user_id:'other',nickname:'Friend',bio:'',avatar_url:null}],onReadMember(){},currentUserId:'me',onPokeMember:member=>pokes.push(member.user_id)};
 let tree=nodes(GroupMembersPanel(props));const buttons=tree.filter(node=>node.props.accessibilityLabel?.endsWith('님 콕 찌르기'));
 assert.equal(buttons.length,1);buttons[0].props.onPress();assert.deepEqual(pokes,['other']);
 tree=nodes(GroupMembersPanel({...props,pokeBusy:true}));assert.equal(tree.find(node=>node.props.accessibilityLabel==='Friend님 콕 찌르기').props.disabled,true);
});
