(() => {
  'use strict';
  const q=(s)=>document.querySelector(s), sections=[...document.querySelectorAll('.chapter')], nav=[...document.querySelectorAll('header nav a')];
  const cfg={
    home:{label:'Identity',caption:'A world of ideas, in motion.',color:[172,151,255],yaw:.26,pitch:.16},
    profile:{label:'Curiosity',caption:'Ideas, learning and exploration.',color:[121,169,255],yaw:.35,pitch:.22},
    education:{label:'Foundation',caption:'Knowledge in layers.',color:[255,180,105],yaw:-.45,pitch:.30},
    skills:{label:'Technology',caption:'A connected developer toolkit.',color:[87,209,242],yaw:.27,pitch:.15},
    work:{label:'Applied AI',caption:'LeafCare AI · A practical case study.',color:[131,229,131],yaw:-.26,pitch:.16},
    contact:{label:'Connection',caption:'The next opportunity awaits.',color:[211,148,255],yaw:.25,pitch:.06}
  };
  const canvas=q('#scene'), ctx=canvas?.getContext('2d'), stage=q('.stage-inner'), reduced=matchMedia('(prefers-reduced-motion: reduce)'), pause=q('#pause'), reset=q('#reset');
  let W=0,H=0,dpr=1,unit=1,cx=0,cy=0,t=0,camera=0,targetCamera=0,mouseX=0,mouseY=0,targetMouseX=0,targetMouseY=0,active='home',previous='home',blend=1,paused=reduced.matches,yaw=.26,pitch=.16,tyaw=.26,tpitch=.16,drag=null,raf=0,last=0,dirty=true;
  const PI=Math.PI,TAU=PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
  const rx=(p,a)=>[p[0],p[1]*Math.cos(a)-p[2]*Math.sin(a),p[1]*Math.sin(a)+p[2]*Math.cos(a)];
  const ry=(p,a)=>[p[0]*Math.cos(a)+p[2]*Math.sin(a),p[1],-p[0]*Math.sin(a)+p[2]*Math.cos(a)];
  const rz=(p,a)=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a),p[2]];
  const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((v,n,i)=>v+n*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>mul(a,1/(Math.hypot(...a)||1)),rgba=(c,a)=>'rgba('+c.map(v=>Math.round(clamp(v,0,255))).join(',')+','+clamp(a,0,1)+')';
  let rng=72112;const random=()=>{rng=(rng*1664525+1013904223)>>>0;return rng/4294967296};
  const dust=Array.from({length:220},()=>[random(),random(),random(),random()]);
  const stars=Array.from({length:150},()=>[(random()-.5)*6,(random()-.5)*5,(random()-.5)*5,random()]);
  function orient(p,rotation=0){return rx(ry(p,yaw+rotation+mouseX*.075),pitch+mouseY*.065)}
  function project(p){const distance=6.8-camera,d=distance-p[2],s=unit*distance/Math.max(d,1.8);return [cx+p[0]*s+mouseX*6,cy-p[1]*s+mouseY*4,p[2]]}
  const proj=(p,r=0)=>project(orient(p,r));
  function path(ps,close=false){if(!ps.length)return;ctx.beginPath();ctx.moveTo(ps[0][0],ps[0][1]);for(let i=1;i<ps.length;i++)ctx.lineTo(ps[i][0],ps[i][1]);if(close)ctx.closePath()}
  function line(ps,color,width=1){path(ps);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
  function glow(x,y,r,color,alpha){const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,rgba(color,alpha));g.addColorStop(.32,rgba(color,alpha*.35));g.addColorStop(1,rgba(color,0));ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)}
  function point(p,c,r=2,alpha=1){ctx.beginPath();ctx.arc(p[0],p[1],r,0,TAU);ctx.fillStyle=rgba(c,alpha);ctx.fill()}
  function mesh(fn,n,m){const faces=[];for(let i=0;i<n;i++)for(let j=0;j<m;j++){const a=fn(i/n,j/m),b=fn((i+1)/n,j/m),c=fn((i+1)/n,(j+1)/m),d=fn(i/n,(j+1)/m);faces.push([a,b,c],[a,c,d]);}return faces}
  const torus=(R,r,n=38,m=9,turn=.0,tilt=.0)=>mesh((u,v)=>rz(rx([(R+r*Math.cos(v*TAU))*Math.cos(u*TAU),(R+r*Math.cos(v*TAU))*Math.sin(u*TAU),r*Math.sin(v*TAU)],tilt),turn),n,m);
  const globe=(r,n=15,m=24)=>mesh((u,v)=>{let a=u*PI,b=v*TAU;return [r*Math.sin(a)*Math.cos(b),r*Math.cos(a),r*Math.sin(a)*Math.sin(b)]},n,m);
  function cube(x,y,z,w,h,d){const p=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(v=>[v[0]*w/2+x,v[1]*h/2+y,v[2]*d/2+z]);return [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]].map(f=>f.map(i=>p[i]))}
  const leaf=(u,v)=>{let x=(v*2-1)*Math.pow(Math.sin(PI*u),.8)*.97,y=-1.37+u*2.72,z=.31*Math.sin(PI*u)*(1-(v*2-1)**2)-.12*(v*2-1)**2+.10*Math.sin(u*TAU);return rz([x,y,z],-.32)};
  const shapes={
    home:[...torus(1.42,.064,62,9,.25,.62),...torus(1.68,.115,64,11,-.64,.93),...torus(1.93,.037,56,8,.8,1.17)],
    profile:globe(1.29,11,18),
    education:[...cube(0,-.83,0,2.25,.25,1.53),...cube(.07,-.48,-.07,2.1,.24,1.49),...cube(-.08,-.13,.07,1.95,.24,1.44),...cube(.08,.22,-.05,1.8,.24,1.35),...cube(-.03,.57,.05,1.66,.24,1.24)],
    skills:globe(.68,10,16),
    work:mesh(leaf,24,12),
    contact:[...torus(1.45,.12,54,10,.15,.16),...torus(1.77,.061,50,8,-.3,.39),...torus(.99,.038,42,7,.7,1.02)]
  };
  const light=norm([-.65,.85,1.2]), rim=norm([.9,-.25,.7]);
  // Deterministic surface points, interpolated between every chapter's actual mesh.
  const sampleCloud=Object.fromEntries(Object.entries(shapes).map(([name,faces])=>[name,Array.from({length:220},(_,i)=>{
    const face=faces[(i*131+Math.floor(i*i*.39))%faces.length];
    return face[0].map((_,j)=>face.reduce((sum,v)=>sum+v[j],0)/face.length);
  })]));
  function morphCloud(a,b,f,color){
    if(a===b||f<=0||f>=1)return;
    const phase=f*f*(3-2*f),visible=Math.sin(f*PI);
    for(let i=0;i<sampleCloud[a].length;i++){
      const p=sampleCloud[a][i].map((v,j)=>lerp(v,sampleCloud[b][i][j],phase));
      const drift=Math.sin(i*2.399+f*TAU)*.30*visible;
      const pp=proj([p[0]+Math.cos(i*2.399)*drift,p[1]+Math.sin(i*2.399)*drift,p[2]+drift],visible*.40);
      const radius=(i%13===0?2.4:1.1)*(0.7+visible*.65);
      if(i%13===0)glow(pp[0],pp[1],radius*5,color,visible*.30);
      point(pp,color,radius,visible*.83);
    }
  }
  function halo(c){
    ctx.save();ctx.translate(cx,cy);ctx.rotate(-.30);
    for(let i=0;i<5;i++){
      ctx.beginPath();ctx.ellipse(0,0,unit*(1.92+i*.16),unit*(.95+i*.12),0,0,TAU);
      ctx.strokeStyle=rgba(c,.026+(i===2?.042:0));ctx.lineWidth=1;ctx.stroke();
    }
    ctx.restore();
  }
  function renderMesh(faces,c,rotation,alpha=1,style='metal',offset=[0,0,0]){
    const sorted=faces.map((face,i)=>{const ps=face.map(p=>orient(add(p,offset),rotation));let n=norm(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])));if(n[2]<0)n=mul(n,-1);return {points:ps.map(project),z:ps.reduce((a,p)=>a+p[2],0)/ps.length,n,i}}).sort((a,b)=>a.z-b.z);
    for(const f of sorted){
      let lit=Math.max(0,dot(f.n,light)),edge=Math.pow(1-Math.abs(f.n[2]),2),spec=Math.pow(Math.max(0,dot(f.n,norm([-.22,.26,1]))),12);
      let intensity=.10+.52*lit+.17*Math.max(0,dot(f.n,rim))+.65*spec;
      if(style==='glass')intensity=.08+lit*.29+edge*.59+spec*.28;if(style==='leaf')intensity=.29+.59*lit;
      const shimmer=style==='leaf'?4*Math.sin(f.i):7*Math.sin(f.i*2.13);
      const rgb=c.map((v,i)=>v*intensity+spec*135+edge*12+shimmer);
      path(f.points,true);ctx.fillStyle=rgba(rgb,alpha*(style==='glass'?.48:1));ctx.fill();ctx.strokeStyle=rgba(c,alpha*(style==='glass'?.31:.14));ctx.lineWidth=style==='metal'?.27:.5;ctx.stroke();
    }
  }
  function orbit(r,tilt,rot,c,phase=0,width=1,lift=0){
    let pts=[];for(let i=0;i<=85;i++){const a=i/85*TAU;pts.push(proj(add(rz(rx([r*Math.cos(a),r*Math.sin(a),0],tilt),rot),[0,lift,0])))}
    for(let i=1;i<pts.length;i++){let z=(pts[i-1][2]+pts[i][2])*.5;line([pts[i-1],pts[i]],rgba(c,z>0?.55:.15),z>0?width:width*.65)}
    const a=phase,pp=proj(add(rz(rx([r*Math.cos(a),r*Math.sin(a),0],tilt),rot),[0,lift,0]));glow(pp[0],pp[1],18,c,.4);point(pp,[233,243,255],2.5);
  }
  function floor(c){const p=proj([0,-1.94,0]);ctx.save();ctx.translate(p[0],p[1]);ctx.scale(1,.2);glow(0,0,unit*1.84,c,.19);ctx.restore();for(let i=0;i<3;i++){let pts=[];for(let j=0;j<=64;j++){const a=j/64*TAU,r=1.2+i*.35;pts.push(proj([r*Math.cos(a),-1.93,r*Math.sin(a)]))}line(pts,rgba(c,.15+i*.035),.8)}}
  function connections(c,pts,links){
    const ps=pts.map(p=>proj(p,t*.06));
    links.forEach(([a,b])=>line([ps[a],ps[b]],rgba(c,.38),1.1));
    ps.sort((a,b)=>a[2]-b[2]).forEach(p=>{const rad=clamp(4+p[2]*1.2,2.5,7.5);glow(p[0],p[1],rad*4,c,.48);point(p,c,rad,.8);point([p[0]-.8,p[1]-.8],[240,248,255],rad*.35,.9)})
  }
  const netPoints=Array.from({length:11},(_,i)=>{const a=i*2.39996,y=1-2*i/10,r=Math.sqrt(Math.max(0,1-y*y));return [1.74*r*Math.cos(a),1.74*y,1.74*r*Math.sin(a)]});
  const netLinks=netPoints.flatMap((p,i)=>netPoints.map((q,j)=>[j,Math.hypot(...sub(p,q))]).filter(([j,d])=>j>i&&d<2.2).map(([j])=>[i,j]));
  const portrait = new Image();
  portrait.onload = () => { document.getElementById('visual-word').hidden=true; draw(); };
  portrait.src='swarup.webp?v=8';
  function drawPortrait(){
    if(!portrait.naturalWidth)return;
    const r=unit*1.55;
    ctx.save();
    ctx.translate(cx+unit*(.07*Math.sin(yaw-.26)+mouseX*.04),cy+unit*(.036*Math.sin(t*1.5)+mouseY*.04));
    ctx.beginPath();ctx.arc(0,0,r,0,TAU);
    const light=ctx.createRadialGradient(.32*r*Math.sin(t*.8),-.23*r,0,0,0,r);
    light.addColorStop(0,'#8c75cf');light.addColorStop(1,'#15162c');
    ctx.fillStyle=light;ctx.fill();
    ctx.strokeStyle='rgba(205,186,255,.72)';ctx.lineWidth=1.4;ctx.stroke();
    ctx.clip();
    ctx.drawImage(portrait,-1.07*r,-.96*r,2.14*r,2.14*r);
    ctx.restore();
  }
  function renderScene(name,alpha,scale=1){
    if(alpha<=.001)return;const c=cfg[name].color,old=unit;unit*=scale;ctx.save();ctx.globalAlpha=alpha;
    glow(cx,cy,unit*2.35,c,.12);floor(c);
    if(name==='home'){
      renderMesh(shapes.home,c,t*.14,1,'metal');
      orbit(2.13,.9,.55,c,t*.7,1.1);orbit(1.21,1.0,-1.1,c,-t*.85+.7,.7);
      for(let i=0;i<12;i++){const a=i/12*TAU+t*.10,p=proj([2.08*Math.cos(a),2.08*Math.sin(a),.4*Math.sin(a*2)]);point(p,c,i%3===0?2.8:1.15,.65);}
      drawPortrait();
    }else if(name==='profile'){
      renderMesh(shapes.profile,c,t*.12,1,'glass');
      orbit(1.67,.9,-.6,c,t*.75);orbit(1.89,1.28,.6,c,-t*.6);
      connections(c,netPoints.slice(0,8),[[0,2],[0,3],[1,3],[1,4],[2,5],[3,6],[4,7],[5,7]]);
    }else if(name==='education'){
      renderMesh(shapes.education,c,.12+Math.sin(t*.3)*.1,1,'metal');
      for(let k=0;k<3;k++){let y=.95+k*.27;const r=.65-k*.12,points=[[-r,y,-r],[r,y,-r],[r,y,r],[-r,y,r],[-r,y,-r]].map(p=>proj(ry(p,t*.2)));line(points,rgba(c,.48-k*.1),1.1)}
      orbit(1.75,1.34,.08,c,t*.61,1,-.16);
    }else if(name==='skills'){
      renderMesh(shapes.skills,c,t*.2,1,'glass');connections(c,netPoints,netLinks);
      orbit(1.99,.9,.8,c,t*.9);orbit(2.13,1.3,-.9,c,-t*.68);
    }else if(name==='work'){
      renderMesh(shapes.work,c,Math.sin(t*.55)*.15,1,'leaf');
      const lp=(u,v)=>proj(add(leaf(u,v),[0,0,.018]),Math.sin(t*.55)*.15);
      const spine=Array.from({length:42},(_,i)=>lp(i/41,.5));line(spine,rgba([219,255,188],.94),1.8);
      for(let n=1;n<7;n++)for(const side of [-1,1]){let u=n*.119+.06;const ps=Array.from({length:19},(_,j)=>lp(u+j/18*.13,.5+side*j/18*.48));line(ps,rgba([211,252,188],.52),.9)}
      orbit(1.91,1.05,.51,c,t*.72);orbit(1.92,.65,-.81,c,-t*.8);
    }else{
      renderMesh(shapes.contact,c,t*.07,1,'metal');
      for(let i=0;i<5;i++){let r=.35+((t*.18+i*.2)%1)*1.06;let ps=Array.from({length:65},(_,j)=>proj([r*Math.cos(j/64*TAU),r*Math.sin(j/64*TAU),0]));line(ps,rgba(c,.18),1)}
      glow(cx,cy,unit*.92,c,.2);glow(cx,cy,unit*.26,[228,211,255],.65);
      orbit(2.09,1.17,-.55,c,t*.65);
    }
    ctx.restore();unit=old;
  }
  function draw(){
    if(!ctx||!W||!H)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
    const fade=blend*blend*(3-2*blend),oldColor=cfg[previous].color,nextColor=cfg[active].color,c=nextColor.map((v,i)=>lerp(oldColor[i],v,fade));
    glow(cx,cy,unit*2.7,c,.15);halo(c);
    dust.forEach((p,i)=>{const x=(p[0]*W+Math.sin(t*.06+p[1]*TAU)*11+W)%W,y=(p[1]*H+t*(p[2]-.3)*2+H*20)%H;point([x,y],p[3]>.75?c:[177,191,221],p[2]>.96?1.6:.65,.09+p[3]*.42);});
    for(const p of stars){const pp=proj(ry(p,t*.035));if(pp[0]>=0&&pp[0]<W&&pp[1]>=0&&pp[1]<H)point(pp,c,p[3]>.94?1.8:.8,.12+p[3]*.37)}
    if(blend<1&&previous!==active)renderScene(previous,1-fade,1+fade*.15);
    renderScene(active,fade,.78+.22*fade);
    morphCloud(previous,active,blend,c);
  }
  function resize(){
    if(!ctx)return;const r=stage.getBoundingClientRect();W=Math.max(1,r.width);H=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,1.6);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    unit=Math.min(W*.219,H*.207);cx=W*.50;cy=H*.47;dirty=true;draw();schedule();
  }
  function tick(ms){
    raf=0;const cadence=innerWidth<=760?31:21;if(!paused&&last&&ms-last<cadence){schedule();return}const dt=last?Math.min((ms-last)/1000,.05):.016;last=ms;
    if(!paused){t+=dt;if(blend<1)blend=Math.min(1,blend+dt*1.28)}
    yaw+= (tyaw-yaw)*.13;pitch+=(tpitch-pitch)*.13;camera+=(targetCamera-camera)*.09;mouseX+=(targetMouseX-mouseX)*.09;mouseY+=(targetMouseY-mouseY)*.09;draw();dirty=false;
    if(!paused||Math.abs(tyaw-yaw)>.002||Math.abs(tpitch-pitch)>.002)schedule();
  }
  function schedule(){if(ctx&&!raf&&!document.hidden)raf=requestAnimationFrame(tick)}
  function scene(name){
    if(name===active)return;previous=active;active=name;blend=paused||reduced.matches?1:0;tyaw=cfg[name].yaw;tpitch=cfg[name].pitch;
    document.body.dataset.scene=name;q('#scene-label').textContent=cfg[name].label;q('#scene-caption').textContent=cfg[name].caption;
    nav.forEach(a=>a.hash==='#'+name?a.setAttribute('aria-current','location'):a.removeAttribute('aria-current'));dirty=true;schedule();
  }
  let scrollJob=0;
  function scroll(){
    scrollJob=0;
    const mobile=innerWidth<=760,stageBottom=mobile?stage.getBoundingClientRect().bottom:0,focus=mobile?stageBottom+Math.max(36,(innerHeight-stageBottom)*.35):innerHeight*.48;
    let chosen=sections[0];for(const el of sections){const r=el.getBoundingClientRect();if(r.top<=focus)chosen=el;if(r.top<innerHeight*.88&&r.bottom>0)el.classList.add('arrived')}
    if(window.scrollY+innerHeight>=document.documentElement.scrollHeight-5)chosen=sections.at(-1);
    scene(chosen.dataset.scene);const rect=chosen.getBoundingClientRect();targetCamera=paused?0:Math.sin(clamp((focus-rect.top)/Math.max(rect.height,1),0,1)*PI)*.42;
    const max=document.documentElement.scrollHeight-innerHeight;q('#progress').style.width=(max>0?window.scrollY/max*100:0)+'%';
  }
  function cueScroll(){if(!scrollJob)scrollJob=requestAnimationFrame(scroll)}
  function setPause(on){paused=on;document.documentElement.classList.toggle('motion-off',on);if(on){targetCamera=0;camera=0;mouseX=mouseY=targetMouseX=targetMouseY=0;}pause.textContent=paused?'Resume motion':'Pause motion';pause.setAttribute('aria-pressed',String(paused));if(paused){blend=1;last=0;draw()}schedule()}
  pause.addEventListener('click',()=>setPause(!paused));reset.addEventListener('click',()=>{tyaw=cfg[active].yaw;tpitch=cfg[active].pitch;t=0;schedule()});
  canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',accepted:e.pointerType!=='touch'};if(!drag.touch){canvas.setPointerCapture(e.pointerId);canvas.classList.add('dragging')}});
  canvas.addEventListener('pointermove',e=>{if(!drag){if(!paused&&e.pointerType==='mouse'){const r=canvas.getBoundingClientRect();targetMouseX=(e.clientX-r.left)/r.width*2-1;targetMouseY=(e.clientY-r.top)/r.height*2-1}return;}const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.accepted){if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(dy))return;drag.accepted=true;try{canvas.setPointerCapture(e.pointerId)}catch{}canvas.classList.add('dragging')}tyaw+=dx*.009;tpitch=clamp(tpitch+dy*.007,-1.1,1.1);drag.x=e.clientX;drag.y=e.clientY;schedule()});
  canvas.addEventListener('pointerleave',()=>{targetMouseX=targetMouseY=0});const end=()=>{drag=null;canvas.classList.remove('dragging')};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
  canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')tyaw-=.25;if(e.key==='ArrowRight')tyaw+=.25;if(e.key==='ArrowUp')tpitch=clamp(tpitch-.2,-1.1,1.1);if(e.key==='ArrowDown')tpitch=clamp(tpitch+.2,-1.1,1.1);schedule()});
  q('#copy-email').addEventListener('click',async()=>{try{await navigator.clipboard.writeText('swarupmalusare26.2@gmail.com');q('#copy-status').textContent='Email copied.'}catch{q('#copy-status').textContent='Select the email address above to copy it.'}});
  reduced.addEventListener?.('change',e=>{if(e.matches)setPause(true)});
  document.addEventListener('visibilitychange',()=>{last=0;if(!document.hidden)schedule()});
  window.addEventListener('scroll',cueScroll,{passive:true});window.addEventListener('resize',cueScroll,{passive:true});
  document.documentElement.classList.add('js');sections[0].classList.add('arrived');
  if(ctx){new ResizeObserver(resize).observe(stage);setPause(paused);resize();schedule()}else{pause.disabled=true;reset.disabled=true}
  scroll();
})();
