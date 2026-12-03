import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';

test('poke sends only scoped target and retry id through authenticated API',async()=>{
 const calls=[],exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/group-pokes.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:()=>({socialRequest:async(...args)=>{calls.push(args);return {queued:true};}})});
 await exports.sendGroupPoke('token','group/id','member/id','retry-id');
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[['token','/groups/group%2Fid/members/member%2Fid/poke','POST',{client_id:'retry-id'}]]);
});

test('web poke alert keeps recipient isolation and opens the group without a diary id',async()=>{
 const events={},shown=[],opened=[];
 const indexedDB={open(){const req={result:{createObjectStore(){},close(){},transaction(){return {objectStore:()=>({get(){const get={};queueMicrotask(()=>get.onsuccess?.());Object.defineProperty(get,'result',{value:'A'});return get;}})};}}};queueMicrotask(()=>req.onsuccess?.());return req;}};
 const self={addEventListener:(name,fn)=>events[name]=fn,location:{origin:'https://example.test'},registration:{showNotification:async(...args)=>shown.push(args)},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(readFileSync(new URL('../public/group-push-sw.js',import.meta.url),'utf8'),{self,indexedDB,URL,URLSearchParams});
 const group='10000000-0000-0000-0000-000000000001',data={kind:'poke',group_id:group,user_id:'A',source_id:'7'};
 let work;events.push({data:{json:()=>data},waitUntil:p=>work=p});await work;
 assert.equal(shown.length,1);assert.equal(shown[0][1].requireInteraction,true);assert.equal(shown[0][1].body,'그룹 멤버가 나를 콕 찔렀어요.');
 for(const kind of ['chat','diary']){events.push({data:{json:()=>({...data,kind})},waitUntil:p=>work=p});await work;assert.equal(shown.at(-1)[1].requireInteraction,true);assert.equal(shown.at(-1)[1].body,kind==='chat'?'그룹에 새 메시지가 도착했어요.':'그룹에 새 별이 올라왔어요.');}
 assert.equal(shown.length,3);
 events.push({data:{json:()=>({...data,user_id:'B'})},waitUntil:p=>work=p});await work;assert.equal(shown.length,3);
 events.notificationclick({notification:{data,close(){}},waitUntil:p=>work=p});await work;
 assert.equal(opened[0],`https://example.test/?groupId=${group}`);
 const diary='20000000-0000-0000-0000-000000000002',reply={...data,kind:'comment',source_id:'9007199254740992',diary_id:diary};
 events.push({data:{json:()=>reply},waitUntil:p=>work=p});await work;
 assert.equal(shown.at(-1)[1].body,'내 일기에 답글이 달렸어요.');assert.equal(shown.at(-1)[1].requireInteraction,true);
 events.notificationclick({notification:{data:reply,close(){}},waitUntil:p=>work=p});await work;
 assert.equal(opened.at(-1),`https://example.test/?groupId=${group}&diaryId=${diary}`);
 const like={...reply,kind:'heart'};events.push({data:{json:()=>like},waitUntil:p=>work=p});await work;
 assert.equal(shown.at(-1)[1].body,'내 일기에 좋아요가 눌렸어요.');
 events.notificationclick({notification:{data:like,close(){}},waitUntil:p=>work=p});await work;
 assert.equal(opened.at(-1),`https://example.test/?groupId=${group}&diaryId=${diary}`);
 events.push({data:{json:()=>({...data,kind:'future'})},waitUntil:p=>work=p});await work;
 assert.equal(shown.at(-1)[1].body,'그룹에 새 알림이 도착했어요.');
});
