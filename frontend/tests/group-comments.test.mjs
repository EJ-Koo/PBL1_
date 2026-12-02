import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
function compile(path,require){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require,encodeURIComponent});return exports;}
const calls=[];const api=compile('../src/lib/group-comments.ts',name=>{if(name==='./group-social-api')return {socialRequest:async(...args)=>{calls.push(args);return {};}};throw Error(name);});
test('comment requests remain scoped to group and diary and use a stable client retry ID',async()=>{
 await api.listDiaryComments('t','g','d','9007199254740993');await api.sendDiaryComment('t','g','d','hello','retry-id');await api.deleteDiaryComment('t','g','d','9007199254740993');
 assert.equal(calls[0][1],'/groups/g/diaries/d/comments?before=9007199254740993');assert.equal(calls[1][2],'POST');assert.equal(calls[1][3].client_id,'retry-id');assert.equal(calls[2][1],'/groups/g/diaries/d/comments/9007199254740993');
});
test('comment pagination merges retries without duplicates or unsafe bigint conversion',()=>{
 const old=[{id:'9007199254740992',body:'old'},{id:'9007199254740993',body:'next'}];
 const merged=api.mergeComments(old,[{id:'9007199254740993',body:'updated'},{id:'2',body:'earlier'}]);
 assert.equal(merged.length,3);assert.equal(merged.map(x=>x.id).join(','),'2,9007199254740992,9007199254740993');assert.equal(merged[2].body,'updated');assert.equal(old[1].body,'next');
});
