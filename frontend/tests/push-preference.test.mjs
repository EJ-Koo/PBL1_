import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
function fixture(){const values=new Map();const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/push-device.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,encodeURIComponent,require:name=>{
 if(name==='./api-config')return {API_BASE_URL:'https://example.invalid'};
 if(name==='@react-native-async-storage/async-storage')return {__esModule:true,default:{getItem:async key=>values.get(key)??null,setItem:async(key,value)=>{values.set(key,value);},removeItem:async key=>{values.delete(key);}}};
 if(name==='expo-crypto')return {randomUUID:()=> 'uuid'};throw Error(name);
 }});return exports;}
test('a legacy opt-in remains selected after the device is retired and another account has no default opt-in',async()=>{
 const f=fixture();await f.savePush({user_id:'A',enabled:true});assert.equal(await f.groupPushOptIn('A'),true);assert.equal(await f.groupPushOptIn('B'),false);
 await f.saveGroupPushOptIn('A',true);await f.forgetPush();assert.equal(await f.groupPushOptIn('A'),true);
});
test('explicit off takes precedence over a stale enabled device',async()=>{
 const f=fixture();await f.savePush({user_id:'A',enabled:true});await f.saveGroupPushOptIn('A',false);assert.equal(await f.groupPushOptIn('A'),false);
 await f.forgetPush();assert.equal(await f.groupPushOptIn('A'),false);
});
