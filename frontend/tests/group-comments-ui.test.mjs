import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const jsx=(type,props)=>({type,props:props??{}});
function nodes(node){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(nodes);return [node,...nodes(node.props?.children)];}
const settle=()=>new Promise(setImmediate);
function fixture({initial=Promise.resolve({items:[],has_more:false})}={}){
 const auth={revision:1,session:{user_id:'A'}},slots=[],effects=[],calls=[],api={listDiaryComments:()=>initial,sendDiaryComment:async(...args)=>{calls.push(args);throw Error('offline');},deleteDiaryComment:async()=>({})};
 const web={openDialog:false,root:{inert:false},events:new Map(),closed:0};
 let cursor=0,uuid=0;const t=x=>x,close=()=>{web.closed++;};
 const react={useState:initial=>{const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},useRef:initial=>{const i=cursor++;return slots[i]??=( {current:initial});},useEffect:(fn,deps)=>{const i=cursor++;if(!slots[i]||deps.some((x,j)=>x!==slots[i].deps[j])){slots[i]?.cleanup?.();const slot={deps};slots[i]=slot;effects.push(()=>{slot.cleanup=fn();});}}};
 const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/components/group-diary-comments.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>{
  if(name==='react')return react;if(name==='react/jsx-runtime')return {jsx,jsxs:jsx};
  if(name==='react-native')return {ActivityIndicator:'Loading',FlatList:'FlatList',KeyboardAvoidingView:'Keyboard',Modal:'Modal',Platform:{OS:'web'},StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:390,height:844})};
  if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({bottom:0})};
  if(name==='expo-crypto')return {randomUUID:()=>`request-${++uuid}`};
  if(name==='@/components/ui-themed')return {UIThemeView:'View',UIThemePressable:'Pressable'};
  if(name==='@/components/app-text')return {Text:'Text',TextInput:'TextInput'};
  if(name==='@/components/ui/space-dialog')return {SpaceDialogFrame:'Frame'};
  if(name==='@/store/diary-context')return {useDiary:()=>({accessToken:'test'})};
  if(name==='@/lib/auth-session')return {authSession:{getRevision:()=>auth.revision,getSnapshot:()=>({session:auth.session})}};
  if(name==='@/lib/language')return {useLanguage:()=>({t,language:'ko'})};
  if(name==='@/lib/notice')return {confirmChoice:(a,b,c,fn)=>fn()};
  if(name==='@/lib/group-comments')return {...api,mergeComments:(old,next)=>[...new Map([...old,...next].map(x=>[x.id,x])).values()]};
  if(name==='@/lib/group-chat')return {chatTimestamp:()=>({date:'2026-12-02',time:'12:00'})};
  throw Error(name);
 },document:{getElementById:()=>web.root,querySelector:()=>web.openDialog?{}:null},window:{addEventListener:(name,fn)=>web.events.set(name,fn),removeEventListener:name=>web.events.delete(name)}});
 const render=()=>{cursor=0;const tree=exports.GroupDiaryComments({groupId:'g',diaryId:'d',diaryText:'preview',onClose:close});while(effects.length)effects.shift()();return nodes(tree);};
 render();return {web,auth,calls,render,button:label=>render().find(x=>x.props.accessibilityLabel===label),input:()=>render().find(x=>x.type==='TextInput'),data:()=>render().find(x=>x.type==='FlatList')?.props.data,dispose:()=>slots.forEach(x=>x?.cleanup?.())};
}
test('failed comment keeps draft and reuses retry UUID, while double press cannot duplicate',async()=>{
 const f=fixture();await settle();f.input().props.onChangeText('  hello  ');const press=f.button('답글 등록');press.props.onPress();press.props.onPress();await settle();
 assert.equal(f.calls.length,1);assert.equal(f.calls[0][3],'hello');const id=f.calls[0][4];assert.equal(f.input().props.value,'  hello  ');
 f.button('답글 등록').props.onPress();await settle();assert.equal(f.calls.length,2);assert.equal(f.calls[1][4],id);f.dispose();
});
test('a late response after logout cannot disclose comments in another account',async()=>{
 let finish;const f=fixture({initial:new Promise(resolve=>finish=resolve)});f.auth.revision=2;f.auth.session={user_id:'B'};f.dispose();finish({items:[{id:'1',body:'private to old scope'}],has_more:false});await settle();
 assert.equal(f.data(),undefined);
});
test('permission errors hide previous comments and block writing',async()=>{
 const f=fixture({initial:Promise.reject(Object.assign(Error('not shared'),{status:404}))});await settle();assert.equal(f.data().length,0);assert.equal(f.input().props.editable,false);assert.equal(f.button('답글 등록').props.disabled,true);f.dispose();
});


test('Escape belongs to the top confirmation and background focus is restored on close',async()=>{
 const f=fixture();await settle();assert.equal(f.web.root.inert,true);
 const event={key:'Escape',preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
 f.web.openDialog=true;f.web.events.get('keydown')(event);
 assert.equal(f.web.closed,0);assert.equal(event.prevented,undefined);assert.equal(event.stopped,undefined);
 f.web.openDialog=false;const keyup={key:'Escape',stopImmediatePropagation(){this.stopped=true;}};
 f.web.events.get('keyup')(keyup);assert.equal(keyup.stopped,true);assert.equal(f.web.closed,0);
 f.web.events.get('keydown')(event);
 assert.equal(f.web.closed,1);assert.equal(event.prevented,true);assert.equal(event.stopped,true);
 f.dispose();assert.equal(f.web.root.inert,false);
});
