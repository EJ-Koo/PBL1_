type Point = {x:number;y:number};
type OrbitActions = {rotate:(dx:number,dy:number)=>void;zoom:(ratio:number)=>void};
export function createOrbitGesture(actions:OrbitActions) {
  const points=new Map<number,Point>();
  let distance:number|null=null, moved=false, travel=0;
  const measure=()=>{const [a,b]=Array.from(points.values());return a&&b?Math.hypot(a.x-b.x,a.y-b.y):null;};
  return {
    down(id:number,point:Point) {
      if(!points.size){moved=false;travel=0;}
      points.set(id,point);distance=measure();
      if(points.size>1)moved=true;
    },
    move(id:number,point:Point) {
      const previous=points.get(id);if(!previous)return false;
      const dx=point.x-previous.x,dy=point.y-previous.y;
      points.set(id,point);travel+=Math.hypot(dx,dy);if(travel>4)moved=true;
      if(points.size>1){
        const next=measure();
        if(distance!=null&&next!=null&&distance>0&&next>0)actions.zoom(distance/next);
        distance=next;
      } else actions.rotate(dx,dy);
      return true;
    },
    up(id:number) {points.delete(id);distance=measure();},
    cancel() {points.clear();distance=null;moved=true;},
    suppressClick:()=>moved,
  };
}

/** Native DOM capture supports multiple fingers; r3f mesh capture does not. */
export function installWebOrbit(element:HTMLElement, actions:OrbitActions) {
  const gesture=createOrbitGesture(actions);
  const captured=new Map<number,Element>();
  const oldTouchAction=element.style.touchAction;
  element.style.touchAction='none';
  const release=(id:number)=>{
    const target=captured.get(id);
    try {if(target?.hasPointerCapture(id))target.releasePointerCapture(id);}catch{/* Removed canvas. */}
    captured.delete(id);
  };
  const down=(event:PointerEvent)=>{
    if(event.button!==0&&event.pointerType!=='touch')return;
    gesture.down(event.pointerId,{x:event.clientX,y:event.clientY});
    // Capture on the original canvas target so its own click/raycast handlers still receive up.
    const target=event.target as Element|null;
    if(target?.setPointerCapture){try{target.setPointerCapture(event.pointerId);captured.set(event.pointerId,target);}catch{/* Unsupported browser. */}}
  };
  const up=(event:PointerEvent)=>{gesture.up(event.pointerId);release(event.pointerId);};
  const move=(event:PointerEvent)=>{
    if(event.pointerType==='mouse'&&(event.buttons&1)===0){
      up(event);
      return;
    }
    if(gesture.move(event.pointerId,{x:event.clientX,y:event.clientY})&&event.cancelable)event.preventDefault();
  };
  const lost=(event:PointerEvent)=>{gesture.up(event.pointerId);captured.delete(event.pointerId);};
  const click=(event:MouseEvent)=>{if(event.detail!==0&&gesture.suppressClick()){event.preventDefault();event.stopPropagation();}};
  const cancel=()=>{gesture.cancel();for(const id of captured.keys())release(id);};
  element.addEventListener('pointerdown',down);
  element.addEventListener('pointermove',move,{passive:false});
  element.addEventListener('pointerup',up);
  element.addEventListener('pointercancel',up);
  element.addEventListener('lostpointercapture',lost);
  element.addEventListener('click',click,true);
  // A release can land outside the canvas if pointer capture was interrupted.
  const releaseOptions={capture:true};
  window.addEventListener('pointerup',up,releaseOptions);
  window.addEventListener('pointercancel',up,releaseOptions);
  window.addEventListener('blur',cancel);
  return ()=>{
    cancel();element.style.touchAction=oldTouchAction;
    element.removeEventListener('pointerdown',down);element.removeEventListener('pointermove',move);
    element.removeEventListener('pointerup',up);element.removeEventListener('pointercancel',up);
    element.removeEventListener('lostpointercapture',lost);element.removeEventListener('click',click,true);
    window.removeEventListener('pointerup',up,releaseOptions);
    window.removeEventListener('pointercancel',up,releaseOptions);
    window.removeEventListener('blur',cancel);
  };
}

export function wheelZoomFactor(deltaY:number,deltaMode:number,pageHeight:number,sensitivity:number) {
  if(!Number.isFinite(deltaY))return 1;
  const unit=deltaMode===1?16:deltaMode===2?Math.max(1,pageHeight):1;
  const delta=Math.min(300,Math.max(-300,deltaY*unit));
  return Math.exp(delta*.0015*(Number.isFinite(sensitivity)&&sensitivity>0?sensitivity:1));
}

export function touchPinchDistance(touches?: readonly { pageX: number; pageY: number }[]) {
  const first = touches?.[0];
  const second = touches?.[1];
  if (!first || !second) return null;
  const distance = Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
  return Number.isFinite(distance) ? distance : null;
}
