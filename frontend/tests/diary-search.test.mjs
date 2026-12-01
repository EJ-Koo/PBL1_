import test from 'node:test';
import assert from 'node:assert/strict';
import { searchEntries, searchMatchLabels, toDateKey } from '../src/lib/diary-search.ts';

const entry=(id,text,primary,extras={})=>({id,text,createdAt:new Date(2026,11,1,12).getTime(),
  planet:{version:'0.2',state:'clear',primary,accents:[]},...extras});
const joy={group:'joy',name:'기쁨·즐거움',label:'뿌듯함',passed:true};
test('body, inferred emotion, and AI keywords each find diaries independently',()=>{
  const rows=[entry('a','마침내 발표를 끝냈다.',joy,{searchKeywords:['소프트웨어 전시회','발표 준비']})];
  for(const query of ['발표','기쁨','즐거움','뿌듯함','전시회','기쁨 전시회'])assert.deepEqual(searchEntries(rows,query,null).map(e=>e.id),['a'],query);
  assert.deepEqual(searchEntries(rows,'여행',null),[]);
  assert.deepEqual(searchMatchLabels(rows[0],'전시회'),['소프트웨어 전시회']);
});
test('date is an AND condition and metadata-only matches sort newest first',()=>{
  const a=entry('a','하루',joy),b={...a,id:'b',createdAt:a.createdAt-86400000};
  assert.deepEqual(searchEntries([b,a],'기쁨',null).map(e=>e.id),['a','b']);
  assert.deepEqual(searchEntries([b,a],'기쁨',toDateKey(b.createdAt)).map(e=>e.id),['b']);
});
test('passed secondary emotions are searchable; unconfirmed or missing analysis is not invented',()=>{
  const a=entry('a','기록',{...joy,passed:false},{planet:{version:'0.2',state:'muted',primary:{...joy,passed:false},accents:[]}});
  assert.deepEqual(searchEntries([a],'기쁨',null),[]);
  const b=entry('b','기록',joy,{planet:{version:'0.2',state:'clear',primary:joy,accents:[{group:'anxiety',name:'불안·당황',label:'걱정'}]}});
  assert.equal(searchEntries([b],'불안',null).length,1);
  assert.equal(searchEntries([{id:'old',text:'친구와 만났다',createdAt:0}],'친구',null).length,1);
});
test('normalization handles whitespace, English metadata, and Korean Unicode composition',()=>{
  const a=entry('a','Cafe',joy,{searchKeywords:['공부'.normalize('NFD')]});
  assert.equal(searchEntries([a],' cafe ',null).length,1);
  assert.equal(searchEntries([a],'공부',null).length,1);
});
