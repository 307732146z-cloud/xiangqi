(()=>{
'use strict';
const $=id=>document.getElementById(id),p=window.Physics,{order,Book}=window.MazeProgress,levels=order.map(id=>window.MAZES[id-1]),sensor=new Sensing.Tilt(window);
const phone=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&/Mobi|Android|iPad|iPhone/.test(navigator.userAgent);
const board=$('board'),wood=$('wood'),dot=$('ball'),goal=$('goal'),gold=$('start'),panel=$('panel'),stick=$('stick'),load=$('load');
const marble=Marble.create(dot,p.radius,matchMedia('(prefers-reduced-motion: reduce)').matches);
const fmt=n=>String(n).padStart(2,'0'),clock=t=>fmt(Math.floor(t/60))+':'+fmt(Math.floor(t%60)),precise=t=>clock(t)+'.'+Math.floor(t*10)%10;
const icon=(el,k)=>el.querySelector('use').setAttribute('href','#'+k);
function stored(k,d){try{return JSON.parse(localStorage.getItem('mm3.'+k))??d}catch{return d}}
function remember(k,v){try{localStorage.setItem('mm3.'+k,JSON.stringify(v))}catch{}}
let useTilt=stored('tilt',phone),sound=stored('sound',true),gain=p.clamp(+stored('gain',100)||100,50,150);
const book=new Book(onSave);let player=book.active,restoreVersion=0;
let n,stage,b,falls=0,elapsed=0,started=false,state='ready',mode='',pending=false,fall=null,respawn=0,auto=false;
let pressed=new Set(),drag=null,toastTimer=0,version=0,page='',from='',draft=false;
let last=0,bank=0,prevHit=0,raf=0,ac,mix,roll,band,noise;
let distance=0,lastRoll=-1;
// Shared by the rolling noise, impacts, falls and chimes, including unmute.
const MASTER_GAIN=.86;
function unlock(){
 if(!sound)return;
 try{
  if(!ac){
   const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
   ac=new AC();mix=ac.createGain();mix.gain.value=MASTER_GAIN;mix.connect(ac.destination);
   const buf=ac.createBuffer(1,ac.sampleRate,ac.sampleRate),a=buf.getChannelData(0);
   for(let i=0;i<a.length;i++)a[i]=2*Math.random()-1;
   noise=ac.createBufferSource();noise.buffer=buf;noise.loop=true;
   band=ac.createBiquadFilter();band.type='lowpass';band.frequency.value=360;
   roll=ac.createGain();roll.gain.value=0;noise.connect(band);band.connect(roll);roll.connect(mix);noise.start();
  }
  if(ac.state!=='running')ac.resume().catch(()=>{});
 }catch{}
}
function rolling(speed=0){
 if(!ac||!roll)return;
 const k=p.clamp(speed/575,0,1);
 if(lastRoll===0&&k===0)return;
 lastRoll=k;
 // Modulate the rolling texture very slightly with each revolution.
 const grain=1+.085*Math.sin(distance/p.radius)+.04*Math.cos(.27*distance);
 const t=ac.currentTime;
 roll.gain.setTargetAtTime(sound ? .145*grain*k**1.22 : 0,t,.023);
 band.frequency.setTargetAtTime(155+620*k,t,.032);
 noise.playbackRate.setTargetAtTime(.42+1.36*k,t,.035);
}
function tone(a,z,v=.13,len=.12,delay=0){
 if(!sound||!ac||!mix||ac.state!=='running')return;
 const t=ac.currentTime+delay,o=ac.createOscillator(),g=ac.createGain();
 o.frequency.setValueAtTime(a,t);o.frequency.exponentialRampToValueAtTime(z,t+len);
 g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+len);
 o.connect(g);g.connect(mix);o.start(t);o.stop(t+len+.02);
}
function chirp(){tone(624,592,.14,.11);tone(906,910,.085,.13,.061)}
function updateSound(){
 const el=$('sound');el.setAttribute('aria-pressed',String(sound));icon(el,sound?'audio':'silent');
 el.title=sound?'关闭音效':'打开音效';el.querySelector('span').textContent=sound?'音效':'静音';
 if(mix)mix.gain.setTargetAtTime(sound ? MASTER_GAIN : 0,ac.currentTime,.014);
}
function toast(text,length=2000){
 clearTimeout(toastTimer);$('notice').textContent=text;$('notice').hidden=!text;
 if(text)toastTimer=setTimeout(()=>$('notice').hidden=true,length);
}
function hint(name,msg){icon($('hint'),name);$('hint').querySelector('span').textContent=msg}
function display(){
 const ready=state==='ready',waiting=state==='calibrating',running=state==='play';
 gold.disabled=pending||state==='win';
 icon(gold,running?'pause':waiting?'hand':'play');
 gold.querySelector('span').textContent=running?'暂停游戏':waiting?'改用拖动':state==='paused'?'继续游戏':'开始游戏';
 $('reset').hidden=!running;$('calibrate').hidden=!(running&&mode==='tilt');
 if(waiting)hint('phone','拿稳手机，正在校准');
 else if(ready?useTilt:mode==='tilt')hint('phone',ready?'轻倾手机，避开黑洞，滚进绿圈':'轻倾加速，反向微倾刹车');
 else if(phone)hint('hand',ready?'按住棋盘拖动，避开黑洞，滚进绿圈':'按住棋盘任意位置拖动，松手减速');
 else hint('keyboard','拖动或用方向键，避开黑洞，滚进绿圈');
}
function tick(){let t=clock(elapsed);if($('time').textContent!==t)$('time').textContent=t}
function place(el,q){el.style.left=(q.x+36)/712*100+'%';el.style.top=(q.y+36)/1032*100+'%'}
function paint(scale=1,opacity=1,x=b.x,y=b.y){
 dot.style.transform='translate3d('+((x-stage.start.x)/(p.radius*2)*100-50)+'%,'+((y-stage.start.y)/(p.radius*2)*100-50)+'%,0) scale('+scale+')';dot.style.opacity=opacity;
}
function clear(){
 pressed.clear();if(drag&&board.hasPointerCapture(drag.id))board.releasePointerCapture(drag.id);
 drag=null;stick.hidden=true;rolling();
}
function init(){
 clear();marble.reset();distance=0;b=p.fresh(stage);fall=null;respawn=0;started=false;elapsed=falls=bank=0;
 $('fx').replaceChildren();$('falls').textContent='0';tick();paint();
}
function stop(){cancelAnimationFrame(raf);sensor.stop();clear();mode='';last=bank=0}
function close(){if(panel.open)panel.close();page=''}
function select(i,next=false){
 if(!player.canOpen(i))return;
 close();stop();toast('');state='ready';pending=true;n=i;stage=p.model(levels[i]);place(goal,stage.goal);place(dot,stage.start);
 $('level').firstChild.nodeValue=fmt(i+1)+' ';
 if(location.search.includes('level=')){try{const u=new URL(location.href);u.searchParams.delete('level');history.replaceState(null,'',u)}catch{}}
 init();display();auto=next;
 const id=++version,src='art/board-'+order[n]+'.webp';
 load.hidden=false;load.disabled=true;load.textContent='加载中…';dot.hidden=goal.hidden=true;
 wood.onload=()=>{
  if(id!==version||!pending)return;
  pending=false;load.hidden=true;dot.hidden=goal.hidden=false;wood.alt='第 '+(n+1)+' 关迷宫';
  if(next&&!panel.open&&!document.hidden)begin();else display();
 };
 wood.onerror=()=>{if(id===version){load.disabled=false;load.textContent='重新加载'}};
 if(wood.getAttribute('src')===src&&wood.complete&&wood.naturalWidth)wood.onload();
 else wood.src=src;
}
function run(m){
 mode=m;state='play';last=bank=0;display();cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);
}
function begin(manual=false){
 if(pending||panel.open)return;
 unlock();toast('');clear();
 if(manual||!useTilt){sensor.stop();run('manual');return}
 if(sensor.enabled){sensor.center();run('tilt');return}
 state='calibrating';display();
 sensor.begin(err=>{
   if(state!=='calibrating'||panel.open)return;
   if(err){
     useTilt=false;run('manual');
     toast((err==='denied'?'未获体感授权':'未读到体感数据')+'，已切换为拖动。可用系统浏览器打开，在设置里重试。',4400);
   }else{run('tilt');chirp()}
 });
}
function reset(){close();init();begin()}
function input(){
 const key=k=>Number(pressed.has(k)),x=key('right')-key('left'),y=key('down')-key('up');
 if(x||y){const a=.40/Math.hypot(x,y);return [x*a,y*a]}
 if(drag?.moved)return [drag.dx*.55,drag.dy*.55];
 return mode==='tilt'?sensor.read():[0,0];
}
function step(dt,x,y){
 if(fall){
   fall.age+=dt;
   if(fall.age>=.57){fall=null;marble.reset();distance=0;b=p.fresh(stage);respawn=.23;clear()}
   return;
 }
 if(respawn>0){respawn=Math.max(0,respawn-dt);return}
 const oldX=b.x,oldY=b.y;
 const r=p.advance(b,stage,x,y,dt);
 const dx=b.x-oldX,dy=b.y-oldY;
 distance+=Math.hypot(dx,dy);
 marble.step(dx,dy);
 // Let the actual friction model determine when the ball starts to move.
 if(!started&&Math.hypot(b.x-stage.start.x,b.y-stage.start.y)>.18)started=true;
 if(r.fall){
   fall={hole:r.fall,age:0};$('falls').textContent=++falls;rolling();tone(510,92,.32,.23);tone(132,58,.36,.175,.18);
 }else if(r.win){
   state='win';stop();paint(1,1,stage.goal.x,stage.goal.y);tick();win();
 }else if(r.hit>52&&performance.now()-prevHit>49){
   prevHit=performance.now();
   const v=Math.min(1,r.hit/420)**.82;
   tone(283,176,.48*v,.087);tone(746,534,.20*v,.041);
   tone(1790,1460,.092*v,.026);tone(4070,3650,.032*v*v,.018);
 }
}
function loop(t){
 if(state!=='play')return;
 const delta=last?Math.max(0,(t-last)/1000):0;last=t;
 if(started)elapsed+=delta;
 bank+=Math.min(delta,.09);const [x,y]=input();
 while(bank>=1/120&&state==='play'){bank-=1/120;step(1/120,x*gain*.01,y*gain*.01)}
 if(state!=='play')return;
 if(fall){
   const k=p.clamp(fall.age/.34,0,1),f=1-(1-k)**3,h=fall.hole;
   paint(Math.max(.001,1-k**1.52),1-k*k,b.x+(h.x-b.x)*f,b.y+(h.y-b.y)*f+k*5);
 }else if(respawn>0){const u=1-respawn/.32;paint(1+.16*Math.sin(u*Math.PI),Math.min(1,2*u))}
 else{marble.paint(b.x,b.y,x,y);paint();rolling(Math.hypot(b.vx,b.vy))}
 tick();raf=requestAnimationFrame(loop);
}
function openPage(name,title,symbol){
 hideProfileHelp();page=name;toast('');
 panel.querySelectorAll('section').forEach(el=>el.hidden=el.id!==name);
 $('caption').textContent=title;$('close').hidden=name==='won';
 panel.querySelector('.badge use').setAttribute('href','#'+symbol);
 if(!panel.open)panel.showModal();panel.scrollTop=0;
 $(name==='won'?'next':name==='paused'?'resume':'close').focus({preventScroll:true});
}
function win(){
 display();
 const before=player.cleared,record=player.complete(n,elapsed,falls);
 const all=player.cleared===levels.length,end=n===levels.length-1;
 [523,659,784,1046].forEach((k,i)=>tone(k,k*1.001,.225,.48,i*.093));
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   const fx=$('fx');fx.style.setProperty('--x',goal.style.left);fx.style.setProperty('--y',goal.style.top);
   for(let i=0;i<54;i++){
    let e=document.createElement('i'),a=Math.random()*Math.PI*2,l=board.clientWidth*(.13+.48*Math.random());
    e.style.background=['#ffd481','#fffdda','#75fdb5','#f9b745'][i%4];
    e.style.setProperty('--dx',Math.cos(a)*l+'px');e.style.setProperty('--dy',Math.sin(a)*l+'px');fx.appendChild(e);
   }
 }
 $('result').textContent='用时 '+precise(elapsed)+'　 掉落 '+falls+' 次';
 $('best').textContent=record?'本关新纪录':'本关最快 '+precise(player.best[n].ms/1000);
 const unlocked=player.cleared>before&&!all;
 $('unlockInfo').textContent=(unlocked?'已解锁第 '+fmt(n+2)+' 关 · ':'')+(book.local&&player.local?'进度已保存':'请备份存档码');
 $('next').textContent=end?'回到第一关':'下一关';
 $('shareText').hidden=$('copied').hidden=true;
 const ticket=version;
 setTimeout(()=>{
   if(state!=='win'||ticket!==version)return;
   $('fx').replaceChildren();openPage('won',end&&all?'全部通关':'第 '+fmt(n+1)+' 关通过','award');
 },650);
}
function freeze(){
 if(state!=='play'&&state!=='calibrating')return;
 if(state==='calibrating')sensor.stop();
 clear();cancelAnimationFrame(raf);state='paused';display();
}
function pause(){
 if(state!=='play'&&state!=='paused'&&state!=='calibrating')return;
 freeze();$('pauseInfo').textContent='第 '+fmt(n+1)+' 关　'+clock(elapsed)+'　掉落 '+falls+' 次';openPage('paused','游戏暂停','pause');
}
function choose(){
 from=page;freeze();renderGrid();openPage('pick','关卡进度','grid');
 if(player.state==='offline')player.sync(true);
}
function saveText(){
 if(!book.local||!player.local)return player.state==='saved'?'请备份存档码':'本机无法保存';
 return ({saving:'正在同步',saved:'云端已同步',offline:'已存本机，待同步',local:'本机自动存档'})[player.state];
}
function symbol(id){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(svg.namespaceURI,'use');
 use.setAttribute('href','#'+id);svg.setAttribute('aria-hidden','true');svg.append(use);return svg;
}
function renderGrid(){
 const through=player.cleared;
 $('progress').textContent='已通关 '+through+' / '+levels.length;
 $('filled').style.width=through/levels.length*100+'%';
 $('rule').textContent=through===levels.length?'全部通关，点击关卡可重玩':through?'已通关的关卡可以重玩，过关后解锁下一关':'从第 1 关开始，每过一关解锁下一关';
 $('saveStatus').textContent='玩家 '+book.number+' · '+saveText();
 const grid=$('tiles');grid.replaceChildren();
 levels.forEach((_,i)=>{
   const el=document.createElement('button'),name='第 '+(i+1)+' 关';
   el.textContent=fmt(i+1);
   if(!player.canOpen(i)){
    el.disabled=true;el.setAttribute('aria-label',name+'，尚未解锁');el.append(symbol('lock'));
   }else{
    const t=document.createElement('small');
    if(i<through){
     t.textContent=precise(player.best[i].ms/1000);
     el.className='passed';el.append(symbol('tick'));
     el.setAttribute('aria-label',name+'，已通关，最快 '+t.textContent+'，点击重玩');
    }else{
     t.textContent=i===n&&state==='paused'?'继续':'挑战';
     el.setAttribute('aria-current','true');
     el.setAttribute('aria-label',name+'，'+t.textContent);
    }
    el.append(t);
    el.onclick=()=>{
     if(!player.canOpen(i))return;
     if(i===n&&state==='paused'){close();begin();return}
     select(i);
    };
   }
   grid.append(el);
 });
}
function onSave(p){
 if(p!==player)return;
 if(page==='pick'){
  const focus=Array.from($('tiles').children).indexOf(document.activeElement);
  renderGrid();if(focus>=0)$('tiles').children[focus]?.focus({preventScroll:true});
 }else if(page==='saves')renderSaves();
}
function renderSaves(){
 const list=$('players');list.replaceChildren();
 book.keys.forEach((key,i)=>{
  const active=player.key===key,p=active?player:book.player(key);
  const btn=document.createElement('button'),desc=document.createElement('small');
  btn.textContent='玩家 '+(i+1);
  desc.textContent=(active?'当前 · ':'')+'已通关 '+p.cleared+' / '+levels.length;
  btn.setAttribute('aria-pressed',String(active));btn.append(desc);
  btn.onclick=()=>{if(active)backToGrid();else changePlayer(book.select(i))};list.append(btn);
 });
 $('export').disabled=player.state!=='saved'||!player.cleared;
 $('transferTip').textContent=!player.cleared?'通过第 1 关后，就能复制存档码到另一台设备。':
  player.state==='saved'?'在新设备的「管理存档」里粘贴存档码。拿到它的人都能使用这份存档，请妥善保管。':
  player.state==='saving'?'正在同步进度，完成后可以复制存档码。':'连网同步后可以复制存档码。';
}
function manage(){
 restoreVersion++;$('code').value='';$('saveMessage').textContent='';$('import').disabled=false;
 $('manualKey').hidden=true;$('manualKey').value='';
 renderSaves();openPage('saves','管理存档','person');
 if(player.state==='offline')player.sync(true);
}
function backToGrid(){
 restoreVersion++;$('code').value='';$('manualKey').value='';renderGrid();openPage('pick','关卡进度','grid');
}
function changePlayer(p){
 restoreVersion++;$('code').value='';$('manualKey').value='';
 player=p;select(p.current);
 toast('玩家 '+book.number+' · 第 '+(p.current+1)+' 关');
 if(p.state!=='saved'&&p.cleared)refreshPlayer();
}
function refreshPlayer(){
 const p=player,v=version,pos=p.current;
 p.sync(true).then(()=>{
  if(player===p&&version===v&&state==='ready'&&!page&&n===pos&&p.current!==pos)select(p.current);
 });
}
$('manage').onclick=manage;$('back').onclick=backToGrid;
$('addPlayer').onclick=()=>changePlayer(book.add());
$('export').onclick=async()=>{
 const id=restoreVersion,key=player.key;
 try{
  await navigator.clipboard.writeText(key);
  if(id===restoreVersion)$('saveMessage').textContent='已复制存档码，请勿公开分享。';
 }catch{
  if(id!==restoreVersion)return;
  const input=$('manualKey');input.value=key;input.hidden=false;input.focus();input.select();
  $('saveMessage').textContent='长按上方存档码复制，请勿公开分享。';
 }
};
$('importForm').onsubmit=async e=>{
 e.preventDefault();const ticket=++restoreVersion;
 $('import').disabled=true;$('saveMessage').textContent='正在读取存档…';
 try{
  const p=await book.restore($('code').value,()=>ticket===restoreVersion);
  if(p)changePlayer(p);
 }catch(e){if(ticket===restoreVersion)$('saveMessage').textContent=e.message}
 finally{if(ticket===restoreVersion)$('import').disabled=false}
};
function option(v){
 draft=v;$('byTilt').setAttribute('aria-pressed',String(v));$('byHand').setAttribute('aria-pressed',String(!v));
 $('tips').textContent=v?'点开始时保持平稳。回到原来的握姿后钢珠会继续滚，想刹车就往反方向轻轻倾一下。读不到体感时会自动切换到拖动。':'按住棋盘任意位置，往想去的方向拖动，拖得越远滚得越快。也可用方向键或 WASD 控制。';
}
function dismiss(){
 if(!page||page==='won')return;
 if(page==='saves'){backToGrid();return}
 if(page==='pick'&&from==='paused'){pause();return}
 if(page==='pick'&&from==='won'){openPage('won','第 '+fmt(n+1)+' 关通过','award');return}
 close();if(state==='paused')begin();else display();
}
$('share').onclick=()=>{
 const score='滚珠迷宫第 '+(n+1)+' 关，我用了 '+precise(elapsed)+'，掉洞 '+falls+' 次。你能比我快吗？';
 const url=location.origin+location.pathname,line=score+' '+url;
 const manual=()=>{const input=$('shareText');input.value=line;input.hidden=false;input.focus();input.select()};
 const copy=()=>{if(navigator.clipboard?.writeText)navigator.clipboard.writeText(line).then(()=>$('copied').hidden=false).catch(manual);else manual()};
 if(navigator.share)navigator.share({title:'滚珠迷宫',text:score,url}).catch(e=>{if(e.name!=='AbortError')copy()});else copy();
};
gold.onclick=()=>{
 if(state==='play')pause();
 else if(state==='calibrating'){useTilt=false;begin(true)}
 else if(state!=='win')begin();
};
$('reset').onclick=$('again').onclick=$('replay').onclick=reset;
$('calibrate').onclick=()=>{sensor.center();b.vx=b.vy=0;chirp();toast('已将当前握姿设为水平',1300)};
$('levels').onclick=()=>{if(state!=='win')choose()};
$('settings').onclick=()=>{
 if(state==='win')return;freeze();option(useTilt);$('gain').value=gain;$('amount').textContent=gain+'%';openPage('setup','游戏设置','gear');
};
$('sound').onclick=()=>{sound=!sound;remember('sound',sound);unlock();updateSound();if(sound)chirp()};
load.onclick=()=>select(n,auto);
$('byTilt').onclick=()=>option(true);$('byHand').onclick=()=>option(false);
$('gain').oninput=e=>$('amount').textContent=e.target.value+'%';
$('confirm').onclick=()=>{gain=Number($('gain').value);remember('gain',gain);useTilt=draft;remember('tilt',draft);if(!draft)sensor.stop();dismiss()};
$('close').onclick=$('resume').onclick=dismiss;$('choose').onclick=choose;
$('next').onclick=()=>{
 unlock();
 if(n===levels.length-1)select(0);else select(n+1,true);
};
panel.oncancel=e=>{e.preventDefault();dismiss()};
panel.onclick=e=>{if(e.target!==panel)return;let r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()};
board.addEventListener('pointerdown',e=>{
 if(e.button!==0||!e.isPrimary||drag||pending||page||state==='win')return;
 e.preventDefault();unlock();const r=board.getBoundingClientRect();board.setPointerCapture(e.pointerId);
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,moved:false};
 stick.style.left=(e.clientX-r.left)+'px';stick.style.top=(e.clientY-r.top)+'px';
});
board.addEventListener('pointermove',e=>{
 if(!drag||drag.id!==e.pointerId||page)return;
 const x=e.clientX-drag.x,y=e.clientY-drag.y,d=Math.hypot(x,y);if(!drag.moved&&d<2)return;
 if(state==='ready'||state==='calibrating'){sensor.stop();run('manual')}
 if(state!=='play')return;
 const k=1/Math.max(p.clamp(board.clientWidth*.155,38,80),d);
 drag.moved=true;drag.dx=x*k;drag.dy=y*k;stick.hidden=false;
 stick.firstChild.style.transform='translate('+drag.dx*30+'px,'+drag.dy*30+'px)';
});
for(const key of ['pointerup','pointercancel','lostpointercapture'])board.addEventListener(key,e=>{if(drag?.id===e.pointerId){drag=null;stick.hidden=true}});
board.oncontextmenu=e=>e.preventDefault();
const bindings={ArrowUp:'up',KeyW:'up',ArrowLeft:'left',KeyA:'left',ArrowDown:'down',KeyS:'down',ArrowRight:'right',KeyD:'right'};
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||page||pending||state==='win')return;
 const k=bindings[e.code];
 if(k){e.preventDefault();if(state==='ready'||state==='calibrating')begin(true);pressed.add(k)}
 else if(!e.repeat){
   if(e.code==='KeyR'&&state==='play')reset();
   if(e.code==='Escape'&&state==='play'){e.preventDefault();pause()}
   if((e.code==='Space'||e.code==='Enter')&&!document.activeElement?.matches('a,button,input,textarea')){e.preventDefault();gold.click()}
 }
});
window.addEventListener('keyup',e=>{if(bindings[e.code])pressed.delete(bindings[e.code])});
// The anchor navigates on its own. If an embedded viewer silently ignores it,
// offer a copy action in the hint area without interrupting the current game.
let profileTimer=0;
function hideProfileHelp(){
 clearTimeout(profileTimer);$('profileHelp').hidden=true;$('hint').hidden=false;
}
$('author').addEventListener('click',e=>{
 if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
 hideProfileHelp();
 profileTimer=setTimeout(()=>{
  if(page||document.hidden||!document.hasFocus())return;
  $('copyProfile').textContent='没打开 𝕏？复制主页链接';
  $('copyProfile').hidden=false;$('profileURL').hidden=true;
  $('hint').hidden=true;$('profileHelp').hidden=false;
  profileTimer=setTimeout(hideProfileHelp,10000);
 },1800);
},{passive:true});
$('copyProfile').onclick=async()=>{
 clearTimeout(profileTimer);
 const url=$('author').href;
 try{
  await navigator.clipboard.writeText(url);
  $('copyProfile').textContent='已复制 𝕏 主页链接';
  profileTimer=setTimeout(hideProfileHelp,1800);
 }catch{
  if($('profileHelp').hidden)return;
  const input=$('profileURL');input.value=url;input.hidden=false;$('copyProfile').hidden=true;
  input.focus();input.select();profileTimer=setTimeout(hideProfileHelp,12000);
 }
};
// Native links handle their own navigation. Freeze when leaving the page
// without letting a modal take focus away from an in-app browser.
function sleep(){hideProfileHelp();freeze();sensor.stop();if(ac?.state==='running')ac.suspend().catch(()=>{})}
document.addEventListener('visibilitychange',()=>{if(document.hidden)sleep()});
window.addEventListener('pagehide',sleep);window.addEventListener('blur',()=>{hideProfileHelp();if(state==='play')freeze()});
function rotate(){if(mode==='tilt'&&state==='play'){pause();sensor.stop()}}
screen.orientation?.addEventListener?.('change',rotate);window.addEventListener('orientationchange',rotate);
const requested=new URLSearchParams(location.search).get('level');
updateSound();select(player.startAt(requested));
if(requested&&!player.canOpen(Number(requested)-1))toast('请先通过前面的关卡');
if(player.cleared||book.returning)refreshPlayer();
if(!book.local||!player.local)toast('浏览器无法保存进度，通关后请备份存档码',4500);
window.addEventListener('online',()=>{if(player.cleared||player.state==='offline')refreshPlayer()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&player.cleared)refreshPlayer()});
window.addEventListener('storage',e=>{
 if(e.key!=='mm3.run.'+player.key)return;
 const before=player.current;player.merge(player.saved());onSave(player);
 if(before!==player.current&&state==='ready'&&!page&&n===before)select(player.current);
});
})();
