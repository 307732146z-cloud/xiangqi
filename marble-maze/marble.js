// Keep the reflected room in world space. The small polishing marks rotate
// on the surface with the displacement of a sphere of radius R.
(function(root){
'use strict';
function create(el,R,skip){
 if(skip)return {reset(){},step(){},paint(){}};
 const face=document.createElement('canvas');
 face.width=face.height=96;
 const ctx=face.getContext('2d');
 if(!ctx)return {reset(){},step(){},paint(){}};
 face.setAttribute('aria-hidden','true');
 el.append(face);
 ctx.translate(48,48);ctx.scale(47,47);
 const positions=[],saved=[];
 // Pairs of tapered scuffs. Projection squashes them near the silhouette.
 for(let i=0;i<17;i++){
   const z=1-2*(i+.5)/17,a=i*2.39996323,s=Math.sqrt(1-z*z);
   saved.push([s*Math.cos(a),s*Math.sin(a),z]);
 }
 let dirty=true,lightX=0,lightY=0;
 const reset=()=>{
   for(let i=0;i<saved.length;i++)positions[i]=saved[i].slice();
   lightX=lightY=0;ctx.clearRect(-1.1,-1.1,2.2,2.2);dirty=true;
 };
 reset();
 function step(dx,dy){
   const d=Math.hypot(dx,dy);
   if(d<1e-6)return;
   const angle=d/R,u=dx/d,v=dy/d,c=Math.cos(angle),s=Math.sin(angle);
   for(const p of positions){
     const tangent=u*p[0]+v*p[1],delta=(c-1)*tangent+s*p[2];
     p[0]+=delta*u;p[1]+=delta*v;p[2]=c*p[2]-s*tangent;
   }
   dirty=true;
 }
 function paint(x,y,tx,ty){
   const a=(x-320)*.00048+tx*.16,b=(y-480)*.00031+ty*.16;
   if(!dirty&&Math.hypot(a-lightX,b-lightY)<.012)return;
   lightX=a;lightY=b;dirty=false;
   ctx.clearRect(-1.1,-1.1,2.2,2.2);
   ctx.save();ctx.beginPath();ctx.arc(0,0,.97,0,2*Math.PI);ctx.clip();
   for(const [x,y,z] of positions){
     if(z<.02)continue;
     ctx.fillStyle='rgba(42,32,23,'+(.25*z)+')';
     ctx.beginPath();ctx.ellipse(x,y,.047,.088*z,-.42,0,Math.PI*2);ctx.fill();
     ctx.fillStyle='rgba(255,254,242,'+(.36*z)+')';
     ctx.beginPath();ctx.ellipse(x-.021,y-.029,.035,.071*z,-.42,0,2*Math.PI);ctx.fill();
   }
   const u=-.28-a,v=-.33-b;
   const shine=ctx.createRadialGradient(u,v,.01,u,v,.36);
   shine.addColorStop(0,'#ffffffde');shine.addColorStop(.37,'#f8feff66');shine.addColorStop(1,'#ffffff00');
   ctx.fillStyle=shine;ctx.fillRect(-1,-1,2,2);
   // The bright strip on the underside reflects the wood as the ball moves.
   const q=.18-a*.85,r=.49-b*.65;
   const bounce=ctx.createRadialGradient(q,r,.015,q,r,.34);
   bounce.addColorStop(0,'#fff3d9a8');bounce.addColorStop(1,'#ffe9bc00');
   ctx.fillStyle=bounce;ctx.fillRect(-1,-1,2,2);
   ctx.restore();
 }
 return {step,paint,reset};
}
root.Marble={create};
})(typeof module==='object'?module.exports:window);
