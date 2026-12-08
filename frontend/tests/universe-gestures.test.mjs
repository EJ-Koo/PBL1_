import test from 'node:test';import assert from 'node:assert/strict';
import {createOrbitGesture,wheelZoomFactor,installWebOrbit,touchPinchDistance} from '../src/lib/universe-gestures.ts';
test('native pinch reads both active touches from one responder event',()=>{
 assert.equal(touchPinchDistance([{pageX:10,pageY:20},{pageX:40,pageY:60}]),50);
 assert.equal(touchPinchDistance([{pageX:10,pageY:20}]),null);
 assert.equal(touchPinchDistance(),null);
});
test('pinch uses a proportional ratio and releases back to drag without jumping',()=>{
 const rotations=[],zooms=[];const g=createOrbitGesture({rotate:(...x)=>rotations.push(x),zoom:x=>zooms.push(x)});
 g.down(1,{x:0,y:0});g.down(2,{x:100,y:0});g.move(2,{x:200,y:0});assert.equal(zooms[0],.5);
 g.up(2);g.move(1,{x:3,y:2});assert.deepEqual(rotations,[[3,2]]);assert.equal(g.suppressClick(),true);
 g.up(1);g.down(3,{x:0,y:0});g.up(3);assert.equal(g.suppressClick(),false);
});
test('zero-distance touches and cancelled pointers cannot corrupt zoom or cause a later jump',()=>{
 const zooms=[],rotations=[];const g=createOrbitGesture({rotate:(...v)=>rotations.push(v),zoom:v=>zooms.push(v)});
 g.down(1,{x:0,y:0});g.down(2,{x:0,y:0});g.move(2,{x:100,y:0});assert.equal(zooms.length,0);
 g.cancel();assert.equal(g.move(2,{x:1000,y:0}),false);
 g.down(3,{x:10,y:10});g.move(3,{x:12,y:13});assert.deepEqual(rotations,[[2,3]]);
});
test('wheel pixels, lines, page deltas and extreme trackpad events use bounded finite factors',()=>{
 assert.equal(wheelZoomFactor(16,0,900,1),wheelZoomFactor(1,1,900,1));
 assert.equal(wheelZoomFactor(100000,0,900,1),wheelZoomFactor(1,2,900,1));
 assert.equal(wheelZoomFactor(NaN,0,900,1),1);
 assert.ok(wheelZoomFactor(-100,0,900,1)<1);
});
test('DOM capture keeps multi-touch active, suppresses drag clicks, and cleans up on blur/unmount',()=>{
 class Target extends EventTarget {style={touchAction:'pan-y'};held=new Set();setPointerCapture(id){this.held.add(id);}hasPointerCapture(id){return this.held.has(id);}releasePointerCapture(id){this.held.delete(id);}}
 const old=globalThis.window;globalThis.window=new EventTarget();const element=new Target(),zooms=[];
 const send=(type,props)=>{const e=new Event(type,{cancelable:true});Object.assign(e,props);element.dispatchEvent(e);return e;};
 const remove=installWebOrbit(element,{rotate(){},zoom:value=>zooms.push(value)});
 try{
  send('pointerdown',{pointerId:1,pointerType:'touch',button:0,clientX:0,clientY:0});
  send('pointerdown',{pointerId:2,pointerType:'touch',button:0,clientX:100,clientY:0});
  assert.equal(element.held.size,2);send('pointermove',{pointerId:2,clientX:200,clientY:0});assert.equal(zooms[0],.5);
  send('pointerup',{pointerId:2});send('pointerup',{pointerId:1});assert.equal(element.held.size,0);
  assert.equal(send('click',{detail:1}).defaultPrevented,true);
  send('pointerdown',{pointerId:3,pointerType:'mouse',button:0,clientX:0,clientY:0});window.dispatchEvent(new Event('blur'));assert.equal(element.held.size,0);
 }finally{remove();globalThis.window=old;}
 assert.equal(element.style.touchAction,'pan-y');
});

test('release outside the canvas after capture fails leaves the next mouse drag usable', () => {
  const old = globalThis.window;
  globalThis.window = new EventTarget();
  const element = new EventTarget();
  element.style = {touchAction: ''};
  element.setPointerCapture = () => { throw new Error('Capture unavailable'); };
  const rotations = [], zooms = [];
  const send = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type, {cancelable: true}), props));
  const remove = installWebOrbit(element, {rotate: (...delta) => rotations.push(delta), zoom: ratio => zooms.push(ratio)});
  try {
    send(element, 'pointerdown', {pointerId: 1, pointerType: 'touch', button: 0, clientX: 0, clientY: 0});
    send(window, 'pointerup', {pointerId: 1});
    send(element, 'pointerdown', {pointerId: 2, pointerType: 'mouse', button: 0, clientX: 10, clientY: 0});
    send(element, 'pointermove', {pointerId: 2, buttons: 1, pointerType: 'mouse', clientX: 20, clientY: 4});
    assert.deepEqual(rotations, [[10, 4]]);
    assert.deepEqual(zooms, []);
  } finally {
    remove();
    globalThis.window = old;
  }
});
