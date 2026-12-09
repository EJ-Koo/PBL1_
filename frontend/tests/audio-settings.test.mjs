import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
globalThis.__audioStorage = new Map([['settings:audio', JSON.stringify({backgroundVolume: 25, effectVolume: 0})]]);
registerHooks({resolve(name, ctx, next) {
  if (name === '@react-native-async-storage/async-storage') return {shortCircuit:true,url:'data:text/javascript,export default {getItem:async k=>globalThis.__audioStorage.get(k)??null,setItem:async(k,v)=>globalThis.__audioStorage.set(k,v)}'};
  return next(name, ctx);
}});
const audio = await import('../src/lib/audio-settings.ts');
test('restores audio, clamps values, notifies playback and serializes persistence', async () => {
  await audio.loadAudioSettings();
  assert.deepEqual(audio.getAudioSettings(), {backgroundVolume:25,effectVolume:0});
  let changed = 0, played = 0;
  const unsub = audio.subscribeAudio(() => changed++), off = audio.subscribeUiEffect(() => played++);
  audio.playUiEffect(); assert.equal(played,0);
  audio.setAudioVolume('effectVolume', 120); audio.playUiEffect();
  assert.equal(played,1); assert.equal(changed,1);
  audio.setAudioVolume('effectVolume',NaN); assert.equal(changed,1);
  audio.setAudioVolume('backgroundVolume',-20); audio.setAudioVolume('backgroundVolume',35);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(JSON.parse(globalThis.__audioStorage.get('settings:audio')),{backgroundVolume:35,effectVolume:100});
  unsub(); off();
});
