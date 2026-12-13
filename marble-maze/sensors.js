(function(root){
'use strict';
const deg=Math.PI/180,clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function frame(x,y,z,angle){
 const r=angle*deg,c=Math.cos(r),s=Math.sin(r);
 return {x:Math.asin(clamp(x*c+y*s,-1,1))/deg,y:Math.atan2(y*c-x*s,z)/deg};
}
function orientation({beta,gamma},angle=0){
 if(!Number.isFinite(beta)||!Number.isFinite(gamma))return null;
 const b=beta*deg,g=gamma*deg;
 return frame(Math.cos(b)*Math.sin(g),Math.sin(b),Math.cos(b)*Math.cos(g),angle);
}
function motion(data,angle=0,sign=1){
 if(!data)return null;
 const {x,y,z}=data;
 if(![x,y,z].every(Number.isFinite))return null;
 const length=Math.hypot(x,y,z);if(length<6||length>13.5)return null;
 return frame(-sign*x/length,sign*y/length,sign*z/length,angle);
}
const maxTilt=18,quiet=.55;
function drive(pos,base){
 const pitch=(pos.y-base.y+540)%360-180;
 const roll=(pos.x-base.x)*Math.min(1.52,1/Math.max(.4,Math.abs(Math.cos(base.y*deg))));
 const angle=Math.hypot(roll,pitch);
 if(angle<=quiet)return [0,0];
 // The input to the integrator is the gravity component along the board.
 // Subtract the tiny neutral zone continuously, including on diagonals.
 const scale=Math.sin(Math.min(angle-quiet,maxTilt)*deg)/(angle*Math.sin(maxTilt*deg));
 return [roll*scale,pitch*scale];
}
function filterWeight(dt,change,source){
 // Small changes near neutral are more likely to be hand tremor.
 // A deliberate tip follows the next sample with much less latency.
 const deliberate=clamp((change-.12)/1.25,0,1);
 const smoothing=source==='motion'?40-21*deliberate:26-17*deliberate;
 return 1-Math.exp(-dt/smoothing);
}
class Tilt{
 constructor(w){this.env=w;this.ticket=0;this.enabled=false;this.angle=()=>w.screen?.orientation?.angle??w.orientation??0}
 stop(){
  this.ticket++;this.enabled=false;clearTimeout(this.watch);clearTimeout(this.prime);
  if(this.onDir)this.env.removeEventListener('deviceorientation',this.onDir);
  if(this.onAcc)this.env.removeEventListener('devicemotion',this.onAcc);
  this.base=this.current=this.onDir=this.onAcc=null;this.stamp=0;
 }
 begin(done){
  this.stop();
  const seq=this.ticket,w=this.env,O=w.DeviceOrientationEvent,M=w.DeviceMotionEvent;
  const finish=err=>{
   if(this.ticket!==seq||this.enabled)return;
   clearTimeout(this.watch);clearTimeout(this.prime);
   if(err){this.stop();done(err);return}
   this.base={...this.current};this.enabled=true;done(null);
  };
  if(!w.isSecureContext||(!O&&!M)){finish('absent');return}
  const listen=()=>{
   if(seq!==this.ticket)return;
   let source=null,gravitySign=0,acc=null;
   const since=performance.now();
   const accept=(kind,value)=>{
    if(seq!==this.ticket||!value)return;
    if(source&&source!==kind&&!(kind==='orientation'&&!this.enabled))return;
    if(!source)this.prime=setTimeout(()=>finish(null),170);
    if(source!==kind)this.current=value;
    source=kind;
    const t=performance.now(),dt=clamp(t-(this.stamp||t),1,150);
    const dx=value.x-this.current.x,dy=(value.y-this.current.y+540)%360-180;
    const a=this.enabled?filterWeight(dt,Math.hypot(dx,dy),kind):1-Math.exp(-dt/58);
    this.current.x+=dx*a;
    this.current.y+=dy*a;
    this.stamp=t;
   };
   this.onDir=e=>accept('orientation',orientation(e,this.angle()));
   this.onAcc=e=>{
    if(source==='orientation')return;
    const g=e.accelerationIncludingGravity;if(!g||!Number.isFinite(g.z))return;
    if(!gravitySign&&(Math.abs(g.z)>1.3||Math.abs(g.y)>2))gravitySign=Math.sign(Math.abs(g.z)>1.3?g.z:g.y);
    if(!gravitySign)return;
    acc=motion(g,this.angle(),gravitySign);if(performance.now()-since>=230)accept('motion',acc);
   };
   w.addEventListener('deviceorientation',this.onDir);w.addEventListener('devicemotion',this.onAcc);
   this.watch=setTimeout(()=>{
     if(!this.current&&acc){this.current=acc;this.stamp=performance.now();source='motion'}
     finish(this.current?null:'absent');
   },1550);
  };
  const owner=typeof O?.requestPermission==='function'?O:typeof M?.requestPermission==='function'?M:null;
  if(!owner){listen();return}
  try{Promise.resolve(owner.requestPermission()).then(status=>status==='granted'?listen():finish('denied')).catch(()=>finish('denied'))}catch{finish('denied')}
 }
 // Browsers can stop emitting orientation events when a phone is held
 // perfectly still. A sustained slope must keep applying gravity.
 read(){return this.enabled&&this.current&&this.base?drive(this.current,this.base):[0,0]}
 center(){if(this.enabled)this.base={...this.current}}
}
root.Sensing={Tilt,drive,orientation,motion,filterWeight};
})(typeof module==='object'?module.exports:window);
