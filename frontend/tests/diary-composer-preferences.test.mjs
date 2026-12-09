import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as preferences from '../src/lib/diary-write-preferences.ts';
function compile(path, require) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url),'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require });
  return exports;
}
const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture(saved = {}) {
  const memory = new Map(Object.entries(saved).map(([user, value]) => [preferences.diaryWritePreferencesKey(user),JSON.stringify(value)]));
  const slots = [], effects = [], notices = [], created = [], deferred = new Map();
  let childKey, cursor = 0, owner = 'A', revision = 1, groups = [{id:'g',name:'group'}];
  const storage = {getItem: async key => deferred.has(key) ? deferred.get(key) : memory.get(key)??null, setItem: async (key, value) => {memory.set(key,value);}};
  const react = {
    useState(initial) { const i=cursor++; if (!(i in slots)) slots[i]=typeof initial==='function'?initial():initial; return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next;}]; },
    useRef(initial) { const i=cursor++; return slots[i]??(slots[i]={current:initial}); },
    useEffect(fn,deps) { const i=cursor++; const old=slots[i]; if (!old || deps.some((value,j)=>!Object.is(value,old.deps[j]))) { slots[i]={deps,cleanup:old?.cleanup}; effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();}); } },
  };
  const require = name => {
    if (name==='react') return react;
    if (name==='react/jsx-runtime') return {jsx:(type,props,key)=>({type,props,key})};
    if (name==='@react-native-async-storage/async-storage') return {__esModule:true,default:storage};
    if (name==='./diary-write-preferences') return preferences;
    if (name==='@/lib/diary-write-preferences') return preferences;
    if (name==='@/lib/diary-write-preferences-storage') return prefStorage;
    if (name==='@/lib/auth-session') return {authSession:{getSnapshot:()=>({session:{user_id:owner}}),getRevision:()=>revision}};
    if (name==='@/lib/audio-settings') return {playUiEffect(){}};
    if (name==='@/components/ui/diary-write-screen') return {DiaryWriteScreen:'DiaryWriteScreen'};
    if (name==='@/lib/feedback') return {showMessage:(...args)=>notices.push(args)};
    if (name==='@/lib/journal') return {MAX_PHOTOS:5};
    if (name==='@/lib/photos') return {pickPhotos:async()=>[],recoverPendingPhotos:async()=>[]};
    if (name==='@/lib/special-planet') return {DIARY_TOPICS:[],SHOW_TOPIC_PICKER:true};
    if (name==='@/store/diary-context') return {useDiary:()=>({groups,dataLoading:false,getEntry:()=>undefined,addEntry:async(...args)=>{created.push(args);return {ok:true,entryId:'created'};},updateEntry:async()=>({ok:true})})};
    throw Error(name);
  };
  let prefStorage;
  try { prefStorage = compile('../src/lib/diary-write-preferences-storage.ts',require); } catch(e) { if(e.code!=='ENOENT')throw e; }
  const {DiaryComposer} = compile('../src/components/diary-composer.tsx',require);
  return {
    memory, deferred, notices, created, storage, prefStorage,
    render() {cursor=0; let result=DiaryComposer({onBack(){},onSaved(){}});if (typeof result.type==='function') {if (result.key!==childKey) {slots.forEach(slot=>slot?.cleanup?.());slots.length=0;childKey=result.key;}cursor=0;result=result.type(result.props);}effects.splice(0).forEach(fn=>fn());return result.props;},
    switchOwner(next) {owner=next;revision++;}, setGroups(next){groups=next;},
  };
}
test('remembered topic and groups restore, save updated choices, and off clears future defaults',async()=>{
  const f=fixture({A:{enabled:true,topic:'travel',groupIds:['g']}});
  assert.equal(f.render().saving,true);await settle();
  let p=f.render();assert.equal(p.rememberSelections,true);assert.equal(p.selectedTopic,'travel');assert.deepEqual([...p.selectedGroupIds],['g']);
  p.onToggleTopic('rest_daily');p.onChangeText('a diary');p=f.render();await p.onSubmit();await settle();
  assert.equal(JSON.parse(f.memory.get(preferences.diaryWritePreferencesKey('A'))).topic,'rest_daily');
  p=f.render();p.onToggleRemember();await settle();p=f.render();
  assert.equal(p.rememberSelections,false);
  assert.deepEqual(JSON.parse(f.memory.get(preferences.diaryWritePreferencesKey('A'))),{enabled:false,topic:'other',groupIds:[]});
});
test('groups that were left are not displayed as retained sharing selections',async()=>{
  const f=fixture({A:{enabled:true,topic:'travel',groupIds:['left','g']}});f.render();await settle();
  assert.deepEqual([...f.render().selectedGroupIds],['g']);
});
test('switching accounts blocks submission and hides previous selections until restore completes',async()=>{
  const f=fixture({A:{enabled:true,topic:'travel',groupIds:['g']}});f.render();await settle();f.render();
  let finish;f.deferred.set(preferences.diaryWritePreferencesKey('B'),new Promise(resolve=>finish=resolve));
  f.switchOwner('B');const p=f.render();
  assert.equal(p.saving,true);assert.equal(p.rememberSelections,false);assert.equal(p.selectedTopic,'other');assert.deepEqual([...p.selectedGroupIds],[]);
  finish(JSON.stringify({enabled:true,topic:'rest_daily',groupIds:['g']}));await settle();
  assert.equal(f.render().selectedTopic,'rest_daily');
});

test('failed checkbox persistence is reported and the optimistic checkbox is reverted',async()=>{
  const f=fixture({A:{enabled:true,topic:'travel',groupIds:['g']}});f.render();await settle();
  f.storage.setItem=async()=>{throw Error('storage offline');};
  f.render().onToggleRemember();await settle();
  assert.equal(f.render().rememberSelections,true);assert.equal(f.notices.length,1);
});
test('writes for one account are ordered and a new read waits for the final snapshot',async()=>{
  const f=fixture(), calls=[];let finish;
  const gate=new Promise(resolve=>finish=resolve);
  f.storage.setItem=async(key,value)=>{calls.push(JSON.parse(value));if(calls.length===1)await gate;f.memory.set(key,value);};
  const first=f.prefStorage.saveDiaryWritePreferences('A',{enabled:true,topic:'travel',groupIds:['g']});
  const last=f.prefStorage.saveDiaryWritePreferences('A',{enabled:false,topic:'other',groupIds:[]});
  const restored=f.prefStorage.readDiaryWritePreferences('A');
  await settle();assert.equal(calls.length,1);
  finish();await Promise.all([first,last]);
  assert.equal((await restored).enabled,false);assert.equal(calls.length,2);
});
test('storage restore failure safely starts private with no remembered topic',async()=>{
  const f=fixture();f.storage.getItem=async()=>{throw Error('storage unavailable');};f.render();await settle();
  const p=f.render();assert.equal(p.saving,false);assert.equal(p.rememberSelections,false);assert.equal(p.selectedTopic,'other');assert.deepEqual([...p.selectedGroupIds],[]);assert.equal(f.notices.length,1);
});
test('a late restore and unsaved text from the old account cannot overwrite the new account',async()=>{
  const f=fixture({B:{enabled:false,topic:'other',groupIds:[]}});let finish;
  f.deferred.set(preferences.diaryWritePreferencesKey('A'),new Promise(resolve=>finish=resolve));
  f.render().onChangeText('private unsaved text');await settle();
  f.switchOwner('B');f.render();await settle();
  finish(JSON.stringify({enabled:true,topic:'travel',groupIds:['g']}));await settle();
  const p=f.render();assert.equal(p.diaryText,'');assert.equal(p.rememberSelections,false);assert.equal(p.selectedTopic,'other');assert.deepEqual([...p.selectedGroupIds],[]);
});
