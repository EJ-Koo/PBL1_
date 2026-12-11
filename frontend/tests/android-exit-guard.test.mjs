import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/components/android-exit-guard.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(platform) {
  const state = { ready: true, canGoBack: false, keyboard: false };
  const alerts = [];
  let back, removed = false, exited = 0, dismissedKeyboard = 0, cleanup;
  const dependencies = {
    'expo-router': { useNavigationContainerRef: () => ({
      isReady: () => state.ready,
      canGoBack: () => state.canGoBack,
    }) },
    react: { useEffect: effect => { cleanup = effect(); } },
    'react-native': {
      Platform: { OS: platform },
      Alert: { alert: (...args) => alerts.push(args) },
      BackHandler: {
        addEventListener(event, listener) {
          assert.equal(event, 'hardwareBackPress');
          back = listener;
          return { remove: () => { removed = true; } };
        },
        exitApp() { exited++; },
      },
      Keyboard: { isVisible: () => state.keyboard, dismiss: () => { dismissedKeyboard++; } },
    },
    '@/lib/language': { getLanguage: () => 'ko' },
    '@/lib/translations': { translate: (_, text) => text },
  };
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: name => dependencies[name] });
  exports.AndroidExitGuard();
  return { state, alerts, back, cleanup, removed: () => removed, exited: () => exited, dismissedKeyboard: () => dismissedKeyboard };
}

test('Android exit confirmation leaves normal back navigation and keyboard dismissal intact', () => {
  const guard = fixture('android');
  guard.state.ready = false;
  assert.equal(guard.back(), false);
  guard.state.ready = true;
  guard.state.canGoBack = true;
  assert.equal(guard.back(), false);
  guard.state.keyboard = true;
  assert.equal(guard.back(), true);
  assert.equal(guard.dismissedKeyboard(), 1);
  assert.equal(guard.alerts.length, 0);
});

test('only confirming the single root exit dialog exits the Android app', () => {
  const guard = fixture('android');
  assert.equal(guard.back(), true);
  assert.equal(guard.back(), true);
  assert.equal(guard.alerts.length, 1);
  guard.alerts[0][2][0].onPress();
  assert.equal(guard.exited(), 0);
  guard.back();
  guard.alerts[1][3].onDismiss();
  assert.equal(guard.exited(), 0);
  guard.back();
  guard.alerts[2][2][1].onPress();
  assert.equal(guard.exited(), 1);
  guard.cleanup();
  assert.ok(guard.removed());
  assert.equal(fixture('web').back, undefined);
  assert.equal(fixture('ios').back, undefined);
});
