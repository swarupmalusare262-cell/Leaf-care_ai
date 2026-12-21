'use strict';
const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto');
const PAGE=fs.readFileSync(__dirname+'/index.html'),W=1000,H=620,rooms=new Map();
const walls=[[230,105,100,145],[670,370,100,145],[230,370,100,145],[670,105,100,145],[420,254,160,112],[462,55,76,88],[462,477,76,88]];
const rnd=()=>crypto.randomBytes(18).toString('hex');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const clean=s=>String(s||'Player').trim().slice(0,18)||'Player';
function player(name,i){return {name:clean(name),token:rnd(),i,x:i?900:100,y:310,a:i?Math.PI:0,hp:100,score:0,cd:0,dash:0,boost:0,dx:0,dy:0,dashHeld:false,shield:0,input:{},seen:Date.now(),stream:null}}
function begin(r){r.phase='countdown';r.until=Date.now()+2500;r.bullets=[];r.pickups=[];r.spawn=Date.now()+9500;r.round++;r.players.forEach((p,i)=>{Object.assign(p,{x:i?900:100,y:310,a:i?Math.PI:0,hp:100,cd:0,dash:0,boost:0,dx:0,dy:0,dashHeld:false,shield:0,input:{}})})}
function create(name){if(rooms.size>=200)throw Error('Arena is full. Try later.');let code;do{code=crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(code));let r={code,players:[player(name,0)],phase:'waiting',round:0,until:0,bullets:[],pickups:[],created:Date.now(),winner:null};rooms.set(code,r);return r}
function blocked(x,y,r=15){return x<r+12||x>W-r-12||y<r+12||y>H-r-12||walls.some(([a,b,w,h])=>x>a-r&&x<a+w+r&&y>b-r&&y<b+h+r)}
function endRound(r,winner){r.players[winner].score++;r.winner=winner;r.bullets=[];r.phase=r.players[winner].score>=5?'finished':'roundover';r.until=Date.now()+2500;r.players.forEach(p=>p.input={})}
function tick(r,dt,now){
 if(r.players.length<2)return;
 if(r.phase==='countdown'&&now>=r.until){r.phase='playing';r.until=now+90000;}
 if(r.phase==='roundover'&&now>=r.until)begin(r);
 if(r.phase!=='playing')return;
 if(now>=r.until){if(r.players[0].hp===r.players[1].hp){begin(r);return}endRound(r,r.players[0].hp>r.players[1].hp?0:1);return}
 if(now>=r.spawn){r.spawn=now+11000;r.pickups=[{x:500,y:200,type:'heal'},{x:500,y:420,type:'shield'}]}
 for(const p of r.players){
  const i=now-p.seen<1000?p.input:{};let x=Number(i.x)||0,y=Number(i.y)||0;let len=Math.hypot(x,y);if(len>1){x/=len;y/=len}
  if(Number.isFinite(i.a))p.a=i.a;
  let speed=225;
  p.dash=Math.max(0,p.dash-dt);
  if(i.d&&!p.dashHeld&&p.dash<=0){p.dash=2.5;p.boost=.22;const l=Math.hypot(x,y);p.dx=l>.1?x/l:Math.cos(p.a);p.dy=l>.1?y/l:Math.sin(p.a)}
  p.dashHeld=!!i.d;
  if(p.boost>0){p.boost=Math.max(0,p.boost-dt);speed=780;x=p.dx;y=p.dy;}
  const steps=Math.max(1,Math.ceil(speed*dt/10));for(let j=0;j<steps;j++){let nx=p.x+x*speed*dt/steps,ny=p.y+y*speed*dt/steps;if(!blocked(nx,p.y))p.x=nx;if(!blocked(p.x,ny))p.y=ny;}
  p.shield=Math.max(0,p.shield-dt);p.cd=Math.max(0,p.cd-dt);
  if(i.f&&p.cd<=0){p.cd=.21;let bx=p.x+Math.cos(p.a)*20,by=p.y+Math.sin(p.a)*20;if(!blocked(bx,by,3))r.bullets.push({x:bx,y:by,vx:Math.cos(p.a)*620,vy:Math.sin(p.a)*620,i:p.i,life:1.65})}
  r.pickups=r.pickups.filter(q=>{if(Math.hypot(q.x-p.x,q.y-p.y)<28){if(q.type==='heal')p.hp=Math.min(100,p.hp+35);else p.shield=5;return false}return true})
 }
 for(const b of r.bullets){b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;if(blocked(b.x,b.y,3)){b.life=0;continue}const p=r.players[1-b.i];if(Math.hypot(b.x-p.x,b.y-p.y)<20){p.hp=Math.max(0,p.hp-(p.shield?10:20));b.life=0;if(p.hp===0){endRound(r,b.i);return}}}
 r.bullets=r.bullets.filter(b=>b.life>0)
}
function state(r){return {code:r.code,phase:r.phase,round:r.round,time:Math.max(0,Math.ceil((r.until-Date.now())/1000)),winner:r.winner,players:r.players.map(({i,name,x,y,a,hp,score,shield,dash,boost,dx,dy,seen})=>({i,name,x,y,a,hp,score,shield,dash,boost,dx,dy,online:Date.now()-seen<8000})),bullets:r.bullets.map(({x,y,i})=>({x,y,i})),pickups:r.pickups}}
let last=Date.now();setInterval(()=>{let now=Date.now(),dt=Math.min(.06,(now-last)/1000);last=now;for(const [code,r] of rooms){if(r.players.every(p=>now-p.seen>120000)){r.players.forEach(p=>p.stream?.end());rooms.delete(code);continue}tick(r,dt,now);const msg='data: '+JSON.stringify(state(r))+'\n\n';for(const p of r.players){if(p.stream&&!p.stream.destroyed&&!p.stream.writableNeedDrain)p.stream.write(msg)}}},40).unref();
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>4096)throw Error('Request too large')}return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{try{let u=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(PAGE)}
 if(u.pathname==='/health')return json(res,200,{ok:true});
 if(req.method==='POST'&&(u.pathname==='/create'||u.pathname==='/join')){let b=await body(req),r,p;if(u.pathname==='/create'){r=create(b.name);p=r.players[0]}else{r=rooms.get(String(b.code||'').toUpperCase());if(!r)return json(res,404,{error:'Room not found. Check the six-character code.'});if(r.players.length>=2)return json(res,409,{error:'This room already has two players.'});p=player(b.name,1);r.players.push(p);begin(r)}return json(res,200,{code:r.code,token:p.token,i:p.i})}
 let data=req.method==='POST'?await body(req):Object.fromEntries(u.searchParams);let r=rooms.get(data.code),p=r?.players.find(p=>p.token===data.token);
 if(!p)return json(res,404,{error:'Room expired or invalid. Create another room.'});
 p.seen=Date.now();
 if(req.method==='GET'&&u.pathname==='/stream'){if(p.stream)p.stream.end();res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();p.stream=res;res.write('data: '+JSON.stringify(state(r))+'\n\n');res.on('close',()=>{if(p.stream===res)p.stream=null});return}
 if(req.method==='POST'&&u.pathname==='/input'){p.input={x:clamp(Number(data.x)||0,-1,1),y:clamp(Number(data.y)||0,-1,1),a:Number.isFinite(data.a)?data.a:p.a,f:data.f===true,d:data.d===true};return json(res,200,{ok:true})}
 if(req.method==='POST'&&u.pathname==='/rematch'){if(r.phase==='finished'){p.ready=true;if(r.players.every(q=>q.ready)){r.players.forEach(q=>{q.score=0;q.ready=false});r.round=0;begin(r)}}return json(res,200,{ok:true})}
 return json(res,404,{error:'Not found'});
 }catch(e){if(!res.headersSent)json(res,400,{error:'Invalid request'});else res.end()}});
server.listen(process.env.PORT||10000,'0.0.0.0',()=>console.log('Neon Crossfire ready'));
