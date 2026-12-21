'use strict';
const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto');
const PAGE=fs.readFileSync(__dirname+'/index.html'),W=1000,H=620,rooms=new Map();
// Every round changes the shared arena. Five maps loop in overtime.
const levels=[
 {name:'Neon District',desc:'Balanced cover, wide lanes',theme:['#172e40','#0a121e','#334f66','#192b3c','#6d8da6'],time:90,walls:[[230,105,100,145],[670,370,100,145],[230,370,100,145],[670,105,100,145],[420,254,160,112],[462,55,76,88],[462,477,76,88]],spots:[[500,200],[500,420]]},
 {name:'Ember Foundry',desc:'Zigzag through narrow corridors',theme:['#482819','#180c10','#8c4d2c','#3d201a','#f6a45b'],time:85,walls:[[245,55,86,240],[669,325,86,240],[245,420,86,145],[669,55,86,145],[440,140,120,75],[440,405,120,75],[435,285,130,50]],spots:[[500,250],[500,370],[500,550]]},
 {name:'Glacier Station',desc:'Long sightlines and fast blasters',theme:['#24465a','#091d30','#4a798c','#183b56','#8de3ff'],time:80,walls:[[180,160,210,60],[610,400,210,60],[180,400,210,60],[610,160,210,60],[455,160,90,65],[455,395,90,65]],spots:[[500,310],[300,310],[700,310]]},
 {name:'Violet Labyrinth',desc:'Close-range duels through a maze',theme:['#372349','#140c22','#754f99','#39234e','#b883f5'],time:75,walls:[[195,80,70,160],[735,380,70,160],[195,380,70,160],[735,80,70,160],[365,80,75,230],[560,310,75,230],[365,450,75,90],[560,80,75,90],[450,245,100,56],[450,319,100,56]],spots:[[500,100],[500,520],[700,310]]},
 {name:'Solar Core',desc:'Final showdown with open crossfire lanes',theme:['#45331b','#160d09','#b18c39','#4d2f1b','#ffcb6c'],time:65,walls:[[210,100,145,75],[645,445,145,75],[210,445,145,75],[645,100,145,75],[420,110,160,80],[420,430,160,80],[285,265,70,90],[645,265,70,90]],spots:[[500,245],[500,375],[500,310]]}
];
const levelFor=r=>levels[(Math.max(1,r.round)-1)%levels.length];
const rnd=()=>crypto.randomBytes(18).toString('hex');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const clean=s=>String(s||'Player').trim().slice(0,18)||'Player';
function player(name,i){return {name:clean(name),token:rnd(),i,x:i?900:100,y:310,a:i?Math.PI:0,hp:100,score:0,cd:0,dash:0,boost:0,dx:0,dy:0,dashHeld:false,shield:0,rapid:0,ammo:24,reload:0,shots:0,input:{},seen:Date.now(),stream:null}}
function begin(r){r.phase='countdown';r.until=Date.now()+2500;r.bullets=[];r.pickups=[];r.spawn=Date.now()+9500;r.zone=600;r.round++;r.players.forEach((p,i)=>{Object.assign(p,{x:i?900:100,y:310,a:i?Math.PI:0,hp:100,cd:0,dash:0,boost:0,dx:0,dy:0,dashHeld:false,shield:0,rapid:0,ammo:24,reload:0,shots:0,input:{}})})}
function create(name){if(rooms.size>=200)throw Error('Arena is full. Try later.');let code;do{code=crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(code));let r={code,players:[player(name,0)],phase:'waiting',round:0,until:0,bullets:[],pickups:[],created:Date.now(),winner:null};rooms.set(code,r);return r}
function blocked(room,x,y,pad=15){return x<pad+12||x>W-pad-12||y<pad+12||y>H-pad-12||levelFor(room).walls.some(([a,b,w,h])=>x>a-pad&&x<a+w+pad&&y>b-pad&&y<b+h+pad)}
function endRound(r,winner){r.players[winner].score++;r.winner=winner;r.bullets=[];r.phase=r.players[winner].score>=5?'finished':'roundover';r.until=Date.now()+2500;r.players.forEach(p=>p.input={})}
function tick(r,dt,now){
 if(r.players.length<2)return;
 if(r.phase==='countdown'&&now>=r.until){r.phase='playing';r.until=now+levelFor(r).time*1000;r.start=now;}
 if(r.phase==='roundover'&&now>=r.until)begin(r);
 if(r.phase!=='playing')return;
 if(now>=r.until){if(r.players[0].hp===r.players[1].hp){begin(r);return}endRound(r,r.players[0].hp>r.players[1].hp?0:1);return}
 r.zone=Math.max(145,600-(Math.max(0,now-r.start-10000)/Math.max(1,levelFor(r).time*1000-10000))*455);
 if(now>=r.spawn){r.spawn=now+11000;r.pickups=levelFor(r).spots.map(([x,y],i)=>({x,y,type:['heal','shield','rapid'][i]}))}
 for(const p of r.players){
  const i=now-p.seen<1000?p.input:{};let x=Number(i.x)||0,y=Number(i.y)||0;let len=Math.hypot(x,y);if(len>1){x/=len;y/=len}
  if(Number.isFinite(i.a))p.a=i.a;
  let speed=185;
  p.dash=Math.max(0,p.dash-dt);
  if(i.d&&!p.dashHeld&&p.dash<=0){p.dash=2.5;p.boost=.22;const l=Math.hypot(x,y);p.dx=l>.1?x/l:Math.cos(p.a);p.dy=l>.1?y/l:Math.sin(p.a)}
  p.dashHeld=!!i.d;
  if(p.boost>0){p.boost=Math.max(0,p.boost-dt);speed=780;x=p.dx;y=p.dy;}
  const steps=Math.max(1,Math.ceil(speed*dt/10));for(let j=0;j<steps;j++){let nx=p.x+x*speed*dt/steps,ny=p.y+y*speed*dt/steps;if(!blocked(r,nx,p.y))p.x=nx;if(!blocked(r,p.x,ny))p.y=ny;}
  if(Math.hypot(p.x-500,p.y-310)>r.zone){p.hp=Math.max(0,p.hp-9*dt);if(p.hp<=0){endRound(r,1-p.i);return}}
  if(p.reload>0){p.reload=Math.max(0,p.reload-dt);if(p.reload===0)p.ammo=24}
  if((i.reload||p.ammo<=0)&&p.reload===0&&p.ammo<24)p.reload=1.6;
  p.shield=Math.max(0,p.shield-dt);p.rapid=Math.max(0,p.rapid-dt);p.cd=Math.max(0,p.cd-dt);
  if(i.f&&p.cd<=0&&p.reload===0&&p.ammo>0){p.ammo--;p.shots++;p.cd=p.rapid>0?.11:.21;let bx=p.x+Math.cos(p.a)*20,by=p.y+Math.sin(p.a)*20;if(!blocked(r,bx,by,3))r.bullets.push({x:bx,y:by,vx:Math.cos(p.a)*620,vy:Math.sin(p.a)*620,i:p.i,life:1.65})}
  r.pickups=r.pickups.filter(q=>{if(Math.hypot(q.x-p.x,q.y-p.y)<28){if(q.type==='heal')p.hp=Math.min(100,p.hp+35);else if(q.type==='shield')p.shield=5;else p.rapid=6;return false}return true})
 }
 for(const b of r.bullets){b.life-=dt;const n=Math.max(1,Math.ceil(Math.hypot(b.vx,b.vy)*dt/8));for(let j=0;j<n&&b.life>0;j++){b.x+=b.vx*dt/n;b.y+=b.vy*dt/n;if(blocked(r,b.x,b.y,3)){b.life=0;break}const p=r.players[1-b.i];if(Math.hypot(b.x-p.x,b.y-p.y)<20){p.hp=Math.max(0,p.hp-(p.shield?10:20));b.life=0;if(p.hp===0){endRound(r,b.i);return}}}}
 r.bullets=r.bullets.filter(b=>b.life>0)
}
function state(r){return {code:r.code,phase:r.phase,round:r.round,level:((Math.max(1,r.round)-1)%levels.length)+1,arena:levelFor(r),time:Math.max(0,Math.ceil((r.until-Date.now())/1000)),winner:r.winner,zone:r.zone||600,players:r.players.map(({i,name,x,y,a,hp,score,shield,rapid,dash,boost,dx,dy,ammo,reload,shots,seen})=>({i,name,x,y,a,hp,score,shield,rapid,dash,boost,dx,dy,ammo,reload,shots,online:Date.now()-seen<8000})),bullets:r.bullets.map(({x,y,i})=>({x,y,i})),pickups:r.pickups}}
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
 if(req.method==='POST'&&u.pathname==='/input'){p.input={x:clamp(Number(data.x)||0,-1,1),y:clamp(Number(data.y)||0,-1,1),a:Number.isFinite(data.a)?data.a:p.a,f:data.f===true,d:data.d===true,reload:data.reload===true};return json(res,200,{ok:true})}
 if(req.method==='POST'&&u.pathname==='/rematch'){if(r.phase==='finished'){p.ready=true;if(r.players.every(q=>q.ready)){r.players.forEach(q=>{q.score=0;q.ready=false});r.round=0;begin(r)}}return json(res,200,{ok:true})}
 return json(res,404,{error:'Not found'});
 }catch(e){if(!res.headersSent)json(res,400,{error:'Invalid request'});else res.end()}});
server.listen(process.env.PORT||10000,'0.0.0.0',()=>console.log('Neon Crossfire ready'));
