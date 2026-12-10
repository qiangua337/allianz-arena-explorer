export function joystickAxes(dx,dy,radius=25){
 if(![dx,dy,radius].every(Number.isFinite)||radius<=0)return{x:0,y:0,thumbX:0,thumbY:0};
 const length=Math.hypot(dx,dy),amount=Math.min(1,length/radius),strength=amount<.09?0:Math.pow((amount-.09)/.91,1.15),nx=dx/(length||1),ny=dy/(length||1);
 return{x:nx*strength||0,y:-ny*strength||0,thumbX:nx*amount*radius,thumbY:ny*amount*radius};
}

// After a canvas swipe, some touch releases arrive without a click. Keep
// keyboard clicks and ignore the compatibility click after a handled tap.
export function bindTouchTap(button,activate,enabled=()=>!button.disabled){
 let touch=null,lastRelease=-Infinity;
 button.onpointerdown=event=>{
  if(event.pointerType==='touch'&&event.isPrimary&&enabled()){
   touch={id:event.pointerId,x:event.clientX,y:event.clientY};
  }
 };
 button.onpointerup=event=>{
  if(event.pointerId!==touch?.id)return;
  const {x,y}=touch;touch=null;
  lastRelease=performance.now();
  if(enabled()&&Math.hypot(event.clientX-x,event.clientY-y)<=10)activate();
 };
 button.onpointercancel=button.onlostpointercapture=event=>{if(event.pointerId===touch?.id)touch=null;};
 button.onclick=event=>{
  if(event.detail>0&&(!event.pointerType||event.pointerType==='touch')&&performance.now()-lastRelease<500)return;
  if(enabled())activate();
 };
}
