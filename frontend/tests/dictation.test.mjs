import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync(new URL('../src/lib/dictation.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(platform, requestPermissionsAsync = async () => ({ granted: true }), timers = { setTimeout, clearTimeout }) {
  const events = new Map();
  const calls = [];
  const recognition = {
    requestPermissionsAsync,
    addListener(name, fn) {
      events.set(name, fn);
      return { remove: () => events.delete(name) };
    },
    start(options) { calls.push(['start', options]); },
    stop() { calls.push(['stop']); },
    abort() { calls.push(['abort']); },
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports, ...timers,
    require: name => name === 'react-native' ? { Platform: { OS: platform } } : { speechRecognition: recognition },
  });
  return { ...exports, events, calls };
}

test('dictation appends to the current draft without exceeding the existing input limit', () => {
  const { appendDictation } = fixture('web');
  assert.equal(appendDictation('오늘은', ' 맑았어요. '), '오늘은 맑았어요.');
  assert.equal(appendDictation('오늘은\n', '맑았어요.'), '오늘은\n맑았어요.');
  assert.equal(appendDictation('오늘은', '맑았어요.', 6), '오늘은 맑았');
  assert.equal(appendDictation('오늘은', '😀', 5), '오늘은');
  assert.equal(appendDictation('기존 긴 글', '새 내용', 4), '기존 긴 글');
});

test('only a final result reaches the selected field, and stopping waits for it', () => {
  const flow = fixture('web', () => assert.fail('The browser handles its own prompt'));
  const drafts = [];
  const callbacks = { onText: text => drafts.push(text), onEnd() {}, onError: assert.fail };
  const session = flow.prepareDictation('ko-KR', callbacks);
  session.start();
  assert.equal(flow.calls[0][1].lang, 'ko-KR');
  assert.equal(flow.prepareDictation('en-US', callbacks), null);
  flow.events.get('result')({ isFinal: false, results: [{ transcript: '오늘' }] });
  assert.deepEqual(drafts, []);
  session.stop();
  session.stop();
  flow.events.get('result')({ isFinal: true, results: [{ transcript: '오늘은 맑았어요.' }] });
  flow.events.get('end')();
  assert.deepEqual(drafts, ['오늘은 맑았어요.']);
  assert.deepEqual(flow.calls.map(([operation]) => operation), ['start', 'stop']);
  assert.equal(flow.events.size, 0);
});

test('leaving during a native permission prompt never starts the microphone afterward', async () => {
  let grant;
  const flow = fixture('android', () => new Promise(resolve => { grant = resolve; }));
  const session = flow.prepareDictation('ko-KR', { onText: assert.fail, onEnd() {}, onError: assert.fail });
  session.start();
  session.cancel();
  grant({ granted: true });
  await new Promise(setImmediate);
  assert.deepEqual(flow.calls, []);
  assert.equal(flow.events.size, 0);
});

test('cancelling while iOS is starting holds the session until native teardown', async () => {
  const flow = fixture('ios');
  const callbacks = { onText: assert.fail, onEnd() {}, onError: assert.fail };
  const session = flow.prepareDictation('ko-KR', callbacks);
  session.start();
  await new Promise(setImmediate);
  session.cancel();
  assert.deepEqual(flow.calls.map(([operation]) => operation), ['start']);
  assert.equal(flow.prepareDictation('ko-KR', callbacks), null);
  flow.events.get('start')();
  assert.deepEqual(flow.calls.map(([operation]) => operation), ['start', 'abort']);
  flow.events.get('result')({ isFinal: true, results: [{ transcript: '취소된 결과' }] });
  flow.events.get('end')();
  assert.equal(flow.events.size, 0);
  flow.prepareDictation('ko-KR', callbacks).cancel();
});

test('a missing end event triggers teardown without giving another field ownership early', () => {
  let recover;
  const flow = fixture('web', undefined, { setTimeout: fn => { recover = fn; return 1; }, clearTimeout() {} });
  const callbacks = { onText() {}, onEnd() {}, onError: assert.fail };
  flow.prepareDictation('ko-KR', callbacks).start();
  flow.events.get('result')({ isFinal: true, results: [{ transcript: '오늘의 기록' }] });
  recover();
  assert.deepEqual(flow.calls.map(([operation]) => operation), ['start', 'abort']);
  assert.equal(flow.prepareDictation('ko-KR', callbacks), null);
  flow.events.get('end')();
  flow.prepareDictation('ko-KR', callbacks).cancel();
});
