(function(root){
'use strict';
const W=640,H=960,unit=80,radius=20.7,holeRadius=24.5,halfBar=7;
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function model(level){
 const scale=([x,y])=>({x:x*unit,y:y*unit}),bars=[];
 for(const pts of level.lines)for(let i=2;i<pts.length;i+=2){
   const x=pts[i-2]*unit,y=pts[i-1]*unit,u=pts[i]*unit,v=pts[i+1]*unit;
   bars.push({x0:Math.min(x,u)-halfBar,y0:Math.min(y,v)-halfBar,x1:Math.max(x,u)+halfBar,y1:Math.max(y,v)+halfBar});
 }
 return {bars,holes:level.holes.map(scale),start:scale(level.start),goal:scale(level.goal)};
}
const fresh=stage=>({...stage.start,vx:0,vy:0});
const maxSlope=18*Math.PI/180;
// Solid sphere rolling without slip. Distances are in board units,
// time in seconds, and the simulated play surface is 40 cm wide.
const gravity=(5/7)*9.81*W/.40;
const fullDrive=gravity*Math.sin(maxSlope),resistance=39;
function collide(b,s){
 let hit=0;
 function push(x,y,depth){
   if(depth<=0)return;
   b.x+=x*depth;b.y+=y*depth;
   const incoming=-(b.vx*x+b.vy*y);if(incoming<=0)return;
   // Gradually suppress bounce at low normal speeds. A ball resting against
   // a rail can continue to roll along it without chattering or sticking.
   const bounce=clamp((incoming-36)/64,0,1)*clamp(.47-incoming*.00019,.31,.45);
   const tangent=-b.vx*y+b.vy*x;
   const loss=clamp((incoming-40)*.0003,0,.12);
   const impulse=incoming*(1+bounce);
   b.vx+=x*impulse+y*tangent*loss;
   b.vy+=y*impulse-x*tangent*loss;
   hit=Math.max(hit,incoming);
 }
 push(1,0,radius-b.x);push(-1,0,b.x+radius-W);push(0,1,radius-b.y);push(0,-1,b.y+radius-H);
 for(const rect of s.bars){
   const dx=b.x-clamp(b.x,rect.x0,rect.x1),dy=b.y-clamp(b.y,rect.y0,rect.y1);
   const d2=dx*dx+dy*dy;
   if(d2>=radius*radius||d2<1e-10)continue;
   const d=Math.sqrt(d2);push(dx/d,dy/d,radius-d);
 }
 return hit;
}
function advance(b,s,x,y,dt){
 const drive=fullDrive/Math.max(1,Math.hypot(x,y));
 let ax=x*drive,ay=y*drive;
 for(const hole of s.holes){
  const u=hole.x-b.x,v=hole.y-b.y,d2=u*u+v*v;
  if(d2<19.6**2)return {fall:hole};
  if(d2<29**2){const a=(29-Math.sqrt(d2))*3.3;ax+=a*u;ay+=a*v}
 }
 const dx=s.goal.x-b.x,dy=s.goal.y-b.y,d=Math.hypot(dx,dy);
 if(d<25)return {win:true};
 if(d<40){ax+=dx*7;ay+=dy*7}
 b.vx+=ax*dt;b.vy+=ay*dt;
 const speed=Math.hypot(b.vx,b.vy);
 if(speed>0){
   // Continuous resistance through level, coasting and reversing. The last
   // term softens extreme tilts so the ball never skips a corridor.
   const drag=resistance+1.66*speed+.0036*speed*speed+.0105*Math.max(0,speed-420)**2;
   const scale=Math.max(0,speed-drag*dt)/speed;
   b.vx*=scale;b.vy*=scale;
 }
 b.x+=b.vx*dt;b.y+=b.vy*dt;
 return {hit:collide(b,s)};
}
root.Physics={model,fresh,advance,W,H,radius,holeRadius,unit,halfBar,clamp};
})(typeof module==='object'?module.exports:window);
