import test from 'node:test';import assert from 'node:assert/strict';
import { controlsFor, idleOrbitYaw, limitDiaryZoom, rotateView, zoomView } from '../src/lib/universe-controls.ts';

test('an idle home camera orbits right once every 150 seconds at different frame rates', () => {
  const input = { pointers: new Set(), lastInputMs: 0 };
  for (const fps of [15, 30, 60, 120]) {
    let yaw = 0;
    for (let frame = 1; frame <= 150 * fps; frame++) {
      yaw += idleOrbitYaw(input, 1200 + frame * 1000 / fps, 1 / fps);
    }
    assert.ok(Math.abs(yaw + 2 * Math.PI) < 1e-9);
  }
});

test('the orbit pauses while held, waits after input, and skips suspended frames', () => {
  const input = { pointers: new Set([1, 2]), lastInputMs: 2000 };
  assert.ok(idleOrbitYaw(input, 9000, 1 / 60) === 0);
  input.pointers.delete(1);
  assert.ok(idleOrbitYaw(input, 9000, 1 / 60) === 0);
  input.pointers.clear();
  assert.ok(idleOrbitYaw(input, 3199, 1 / 60) === 0);
  assert.ok(idleOrbitYaw(input, 3205, 1 / 60) < 0);
  assert.ok(idleOrbitYaw(input, 60000, 50) === 0);
});
test('home and all groups share angle and zoom within one login, while accounts stay isolated',()=>{
 const home=controlsFor('test:home'),a=controlsFor('test:group:a'),b=controlsFor('test:group:b');
 assert.equal(home,a);assert.equal(home,b);
 rotateView(home,25,10,1.2);zoomView(home,.8);
 assert.equal(a.zoom,.8);assert.equal(b.yaw,.3);
 rotateView(a,30,-20,.5);zoomView(a,1.4);assert.equal(home.zoom,a.zoom);
 assert.equal(controlsFor('test:group:a'),a);assert.equal(controlsFor('test:home').zoom,.8*1.4);
 assert.deepEqual(controlsFor('new-session:group:a'),{yaw:0,pitch:0,zoom:1});
});
test('pinch is proportional, zoom and vertical rotation have shared bounds',()=>{
 const view=controlsFor('limits:home');zoomView(view,100/200);assert.equal(view.zoom,.5);
 zoomView(view,.0001);assert.equal(view.zoom,.25);zoomView(view,1000);assert.equal(view.zoom,5);
 rotateView(view,0,100000,1);assert.equal(view.pitch,Math.PI/2);
 rotateView(view,0,-100000,1);assert.equal(view.pitch,-Math.PI/2);
});

test('practice rotation is isolated from the account and a replay starts with a fresh camera',()=>{
 const real=controlsFor('tutorial-isolation-account:home');rotateView(real,12,8,1);zoomView(real,1.5);
 const before={...real};
 const practice=controlsFor('tutorial-account-1:home');rotateView(practice,60,40,1);zoomView(practice,3);
 assert.deepEqual(real,before);
 assert.deepEqual(controlsFor('tutorial-account-2:home'),{yaw:0,pitch:0,zoom:1});
});

test('opening a diary limits extreme zoom without moving angle or zooming in from a distant view', () => {
 const view={yaw:1,pitch:.3,zoom:.25};limitDiaryZoom(view);
 assert.deepEqual(view,{yaw:1,pitch:.3,zoom:.6});
 zoomView(view,.5);limitDiaryZoom(view);assert.equal(view.zoom,.6);
 view.zoom=2;limitDiaryZoom(view);assert.equal(view.zoom,2);
});
