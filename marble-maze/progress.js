(function(root){
'use strict';
// Positions are in difficulty order. Values are immutable ids shared by
// levels.js, the rendered boards and legacy best scores. See src/rank.cjs.
const order=Object.freeze([2,1,3,11,4,6,5,8,12,9,10,7]),count=order.length;
const keyPattern=/^MZ-[a-zA-Z0-9_-]{22}$/;
function newKey(){
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 return 'MZ-'+btoa(String.fromCharCode(...bytes)).slice(0,22).replaceAll('+','-').replaceAll('/','_');
}
const validKey=k=>typeof k==='string'&&keyPattern.test(k);
const inRange=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const valid=r=>r&&inRange(r.level,1,count)&&inRange(r.ms,1,2147483647)&&inRange(r.falls,0,1000000);
const faster=(r,old)=>!old||r.ms<old.ms||(r.ms===old.ms&&r.falls<old.falls);
function read(key,fallback){
 try{return JSON.parse(localStorage.getItem('mm3.'+key))??fallback}catch{return fallback}
}
function write(key,data){
 try{localStorage.setItem('mm3.'+key,JSON.stringify(data));return true}catch{return false}
}
async function request(key,records=[]){
 const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),9000);
 try{
  const res=await fetch('https://marble-maze.lithekestrel10.chatgpt.site/api/progress',{
    method:'POST',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify({key,records}),cache:'no-store',signal:ctl.signal,keepalive:true});
  if(!res.ok)throw Error('Save unavailable');
  const data=await res.json();
  if(!Array.isArray(data.records)||!data.records.every((r,i)=>valid(r)&&r.level===i+1))throw Error('Incomplete record');
  return data.records;
 }finally{clearTimeout(timeout)}
}
class Player{
 constructor(key,send,notify){
  this.key=key;this.send=send;this.notify=notify;
  this.best=[];this.remote=[];this.busy=null;this.state='local';
  this.merge(this.saved());
 }
 saved(){return read('run.'+this.key,[])}
 merge(rows){
  if(!Array.isArray(rows))return;
  for(const r of rows)if(valid(r)&&faster(r,this.best[r.level-1]))this.best[r.level-1]={level:r.level,ms:r.ms,falls:r.falls};
 }
 persist(){
  this.merge(this.saved());
  this.local=write('run.'+this.key,this.best.filter(Boolean));
 }
 // Ignore the old freely selectable "last level". Only an unbroken chain
 // opens the next board. Previously earned times stay attached to their maze.
 migrate(rows){
  order.forEach((board,i)=>{
   const r=rows?.[board-1];
   if(r&&Number.isFinite(r.time)&&r.time>0)this.merge([{level:i+1,ms:Math.round(r.time*1000),falls:r.falls}]);
  });
 }
 get cleared(){let i=0;while(this.best[i])i++;return i}
 get current(){return Math.min(this.cleared,count-1)}
 canOpen(i){return inRange(i,0,this.current)}
 startAt(value){
  const i=Number(value)-1;
  return this.canOpen(i)?i:this.current;
 }
 complete(i,seconds,falls){
  const r={level:i+1,ms:Math.max(1,Math.round(seconds*1000)),falls};
  if(!this.canOpen(i)||!valid(r))return false;
  this.merge(this.saved());
  const record=faster(r,this.best[i]);
  this.merge([r]);this.persist();this.sync();
  return record;
 }
 pending(){return this.best.slice(0,this.cleared).filter(r=>faster(r,this.remote[r.level-1]))}
 sync(check=false){
  if(this.busy)return this.busy;
  if(!check&&!this.pending().length)return Promise.resolve();
  this.state='saving';
  this.busy=(async()=>{
   try{
    if(check){this.remote=await this.send(this.key);this.merge(this.remote);this.persist()}
    // Only send new or improved records. Coalesce wins while an earlier
    // request is in flight, and retry offline records in order on reconnect.
    for(;;){
     const rows=this.pending();
     if(!rows.length)break;
     this.remote=await this.send(this.key,rows);
     if(this.remote.length<rows.at(-1).level)throw Error('Incomplete save');
     this.merge(this.remote);this.persist();
    }
    this.state=this.remote.length?'saved':'local';
   }catch{this.state='offline'}
  })().finally(()=>{this.busy=null;this.notify(this)});
  this.notify(this);return this.busy;
 }
}
class Book{
 constructor(onChange=()=>{},send=request){
  this.send=send;this.onChange=onChange;
  const keys=read('players',[]);
  this.keys=Array.isArray(keys)?[...new Set(keys.filter(validKey))]:[];
  const last=read('active','');
  const key=this.keys.includes(last)?last:this.keys[0];
  this.returning=Boolean(key);this.open(key||newKey(),[],!key);
 }
 player(key){return new Player(key,this.send,p=>{if(this.active===p)this.onChange(p)})}
 open(key,rows=[],legacy=false){
  if(!validKey(key))throw Error('Invalid player');
  const p=this.player(key);
  if(legacy)p.migrate(read('best',{}));
  p.merge(rows);p.remote=rows;p.persist();
  if(!this.keys.includes(key))this.keys.push(key);
  this.local=write('players',this.keys)&&write('active',key);
  this.active=p;
  return p;
 }
 get number(){return this.keys.indexOf(this.active.key)+1}
 add(){return this.open(newKey())}
 select(i){
  if(!inRange(i,0,this.keys.length-1))return;
  return this.open(this.keys[i]);
 }
 async restore(text,stillOpen=()=>true){
  const k=text.trim();
  if(!validKey(k))throw Error('请检查存档码是否完整');
  let rows;
  try{rows=await this.send(k)}catch{throw Error('暂时连不上，请稍后重试')}
  if(!rows.length)throw Error('没有找到这份存档，请核对存档码');
  if(!stillOpen())return;
  const p=this.open(k,rows);p.state='saved';return p;
 }
}
root.MazeProgress={order,Book};
})(typeof module==='object'?module.exports:window);
