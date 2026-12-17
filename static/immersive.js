/* Responsive local scene + a genuine 3-D botanical mesh projected onto canvas.
   No model requests, network libraries, sensor input or real diagnosis here. */
(() => {
  'use strict';
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const fine=matchMedia('(hover: hover) and (pointer: fine)');
  for(const scene of document.querySelectorAll('.lc-immersive')){
    let frame=0,x=0,y=0;
    const reset=()=>{cancelAnimationFrame(frame);frame=0;scene.style.setProperty('--lc-depth-x','0px');scene.style.setProperty('--lc-depth-y','0px');};
    scene.addEventListener('pointermove',event=>{
      if(media.matches||!fine.matches||event.pointerType!=='mouse')return;
      const r=scene.getBoundingClientRect();
      x=12*((event.clientX-r.left)/r.width-.5);y=10*((event.clientY-r.top)/r.height-.5);
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;scene.style.setProperty('--lc-depth-x',x+'px');scene.style.setProperty('--lc-depth-y',y+'px');});
    },{passive:true});
    scene.addEventListener('pointerleave',reset);
    media.addEventListener?.('change',reset);
  }
  const dialog=document.getElementById('lcLeafDialog'),open=document.getElementById('lcOpenLeaf'),canvas=document.getElementById('lcLeafCanvas');
  if(!dialog||!open||!canvas)return;
  const words={
    en:['Explore 3D leaf','Interactive botanical model','Rotate a model leaf to explore its shape and vein structure.','Close','Rotate left','Rotate right','Tilt up','Tilt down','Reset','Auto rotate','Drag or use arrow keys','Illustration only — this is not your plant scan or a disease diagnosis.','The 3D renderer is unavailable on this device. You can still use Plant Scan.'],
    hi:['3D पत्ती देखें','इंटरैक्टिव पत्ती मॉडल','पत्ती का आकार और नसें देखने के लिए मॉडल घुमाएँ।','बंद करें','बाएँ घुमाएँ','दाएँ घुमाएँ','ऊपर झुकाएँ','नीचे झुकाएँ','रीसेट','अपने आप घुमाएँ','खींचें या तीर की कुंजियाँ दबाएँ','केवल चित्रण — यह आपके पौधे की जाँच या बीमारी का निदान नहीं है।','इस डिवाइस पर 3D मॉडल उपलब्ध नहीं है। आप पौधे की जाँच कर सकते हैं।'],
    mr:['3D पान पहा','परस्परसंवादी पानाचे मॉडेल','पानाचा आकार आणि शिरा पाहण्यासाठी मॉडेल फिरवा.','बंद करा','डावीकडे फिरवा','उजवीकडे फिरवा','वर झुकवा','खाली झुकवा','रीसेट','आपोआप फिरवा','ओढा किंवा बाण कळा वापरा','फक्त चित्रण — ही तुमच्या झाडाची तपासणी किंवा रोगाचे निदान नाही.','या उपकरणावर 3D मॉडेल उपलब्ध नाही. तुम्ही वनस्पती तपासणी वापरू शकता.']
  };
  function translate(){
    const code=window.leafcareLanguage?.()||document.getElementById('languagePicker')?.value||document.documentElement?.lang||'en';
    const labels=words[code]||words.en;
    for(const el of document.querySelectorAll('[data-lc-word]'))el.textContent=labels[Number(el.dataset.lcWord)];
    canvas.setAttribute('aria-label',labels[1]+'. '+labels[10]);
  }
  document.getElementById('languagePicker')?.addEventListener('change',translate);
  document.addEventListener('leafcare:languagechange',translate);
  translate();
  const openers=[open,...document.querySelectorAll('[data-lc-open]')];
  if(typeof dialog.showModal!=='function'){openers.forEach(button=>button.hidden=true);return;}
  let returnFocus=open;
  let ctx=null;try{ctx=canvas.getContext('2d',{alpha:true});}catch{}
  const close=document.getElementById('lcCloseLeaf'),auto=document.getElementById('lcAutoLeaf');
  let yaw=-.42,pitch=.20,roll=-.52,spinning=false,frame=0,last=0,drag=null,resizeObserver=null;
  const W=26,H=38,TAU=Math.PI*2;
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const fract=x=>x-Math.floor(x);
  const hash=(a,b)=>fract(Math.sin(a*127.1+b*311.7)*43758.5453);
  // A curved, slightly asymmetrical lamina. All coordinates are genuine x/y/z.
  function leaf(u,v){
    const width=.58*Math.pow(Math.max(0,Math.sin(Math.PI*v)),.87)*(1-.22*v);
    const edge=1+.045*Math.sin(v*TAU*11)*Math.pow(Math.abs(u),4);
    const x=u*width*edge+.07*Math.sin(v*Math.PI);
    const y=(v-.5)*1.85;
    const z=.13*Math.sin(v*Math.PI)-.19*u*u*Math.sin(v*Math.PI)+.045*Math.sin(v*TAU*2+u*2)*u*u;
    return [x,y,z];
  }
  function rotate(p){
    const [x,y,z]=p;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const xx=x*cy+z*sy,zz=-x*sy+z*cy,yy=y*cp-zz*sp,depth=y*sp+zz*cp;
    return [xx*Math.cos(roll)-yy*Math.sin(roll),xx*Math.sin(roll)+yy*Math.cos(roll),depth];
  }
  const faces=[];
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const u=i*2/W-1,u2=(i+1)*2/W-1,v=j/H,v2=(j+1)/H;
    const a=leaf(u,v),b=leaf(u2,v),c=leaf(u2,v2),d=leaf(u,v2),grain=hash(i,j);
    faces.push({p:[a,b,c],grain,u,v},{p:[a,c,d],grain,u,v});
  }
  const veins=[];
  const sample=(fn,n)=>Array.from({length:n+1},(_,i)=>fn(i/n));
  veins.push({p:sample(t=>leaf(0,t),45),width:2.4,main:true});
  for(let j=1;j<=10;j++)for(const side of [-1,1]){
    const v0=.045+j*.075;
    const bend=(1-v0)*.23;
    const fn=t=>leaf(side*t,clamp(v0+bend*t+.018*Math.sin(t*Math.PI),0,1));
    veins.push({p:sample(fn,16),width:1.1,main:false});
    for(let k=1;k<=3;k++){
      const s=k*.22;
      veins.push({p:sample(t=>leaf(side*(s+(1-s)*t*.45),clamp(v0+bend*s+.018*Math.sin(s*Math.PI)+t*.065,0,1)),7),width:.55,main:false});
    }
  }
  const droplets=Array.from({length:32},(_,i)=>{const v=.1+hash(i,37)*.77,u=(hash(i,21)-.5)*1.72;return {p:leaf(u,v),r:1.2+hash(i,72)*2.2};});
  function drawScene(canvas,ctx){
    if(!ctx)return;
    const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.7);
    if(rect.width<1||rect.height<1)return;
    const width=Math.round(rect.width*dpr),height=Math.round(rect.height*dpr);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const w=rect.width,h=rect.height,scale=Math.min(w*.46,h*.40);
    ctx.clearRect(0,0,w,h);
    const project=q=>{const perspective=3.8/(3.8-q[2]);return [w*.5+q[0]*scale*perspective,h*.46-q[1]*scale*perspective,q[2]];};
    function path(points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));}
    // Ground shadow anchors the floating leaf in space.
    ctx.save();ctx.translate(w*.5,h*.87);ctx.scale(1,.19);const shadow=ctx.createRadialGradient(0,0,0,0,0,scale*.9);shadow.addColorStop(0,'#0009');shadow.addColorStop(1,'#0000');ctx.fillStyle=shadow;ctx.beginPath();ctx.arc(0,0,scale*.9,0,TAU);ctx.fill();ctx.restore();
    const mapped=faces.map(f=>{
      const q=f.p.map(rotate),p=q.map(project);
      const a=q[0],b=q[1],c=q[2],d=b.map((n,i)=>n-a[i]),e=c.map((n,i)=>n-a[i]);
      const n=[d[1]*e[2]-d[2]*e[1],d[2]*e[0]-d[0]*e[2],d[0]*e[1]-d[1]*e[0]];
      const len=Math.hypot(...n)||1;const light=Math.abs((n[0]*-.34+n[1]*.55+n[2]*.76)/len);
      const tone=clamp(.4+light*.62+f.grain*.055-Math.abs(f.u)*.08,0,1);
      const color='rgb('+Math.round(22+tone*72)+','+Math.round(65+tone*111)+','+Math.round(27+tone*55)+')';
      return {p,color,depth:(q[0][2]+q[1][2]+q[2][2])/3};
    }).sort((a,b)=>a.depth-b.depth);
    for(const f of mapped){path(f.p);ctx.closePath();ctx.fillStyle=f.color;ctx.fill();ctx.strokeStyle=f.color;ctx.lineWidth=.48;ctx.stroke();}
    // Thin, raised midrib and branching veins. Surface lighting changes with orientation.
    const front=Math.cos(yaw)*Math.cos(pitch);
    if(Math.abs(front)>.15){
      ctx.lineCap='round';ctx.lineJoin='round';
      for(const v of veins){path(v.p.map(rotate).map(project));ctx.strokeStyle=v.main?'rgba(211,244,151,.88)':'rgba(202,235,156,.47)';ctx.lineWidth=v.width*Math.max(.55,scale/150);ctx.stroke();}
      if(front>0){for(const d of droplets){const [x,y]=project(rotate(d.p));const r=d.r*Math.max(.6,scale/155);
        const g=ctx.createRadialGradient(x-r*.38,y-r*.5,0,x,y,r);g.addColorStop(0,'#f4fffbdc');g.addColorStop(.28,'#c5e8d65c');g.addColorStop(.8,'#3c6b4790');g.addColorStop(1,'#c5eac27a');
        ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=g;ctx.fill();}
      }
    }
    // Petiole, extending from the base of the blade.
    path([rotate(leaf(0,0)),rotate([-.03,-1.17,.01])].map(project));ctx.strokeStyle='#a2bd72';ctx.lineWidth=Math.max(2,scale*.023);ctx.stroke();
  }
  function draw(){if(dialog.open)drawScene(canvas,ctx);}
  const preview=document.getElementById('lcDashboardLeaf');
  if(preview){
    let previewCtx;try{previewCtx=preview.getContext('2d',{alpha:true});}catch{}
    if(!previewCtx)preview.hidden=true;
    const paint=()=>{if(dialog.open||document.hidden||!previewCtx)return;drawScene(preview,previewCtx);};
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(paint).observe(preview);
    let pending=0;
    preview.addEventListener('pointermove',event=>{
      if(media.matches||!fine.matches||event.pointerType!=='mouse'||dialog.open)return;
      const rect=preview.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      yaw=-.42+(event.clientX-rect.left-rect.width/2)/rect.width*.7;
      pitch=.20+(event.clientY-rect.top-rect.height/2)/rect.height*.5;
      if(!pending)pending=requestAnimationFrame(()=>{pending=0;paint();});
    },{passive:true});
    preview.addEventListener('pointerleave',()=>{if(!dialog.open){yaw=-.42;pitch=.20;paint();}});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)paint();});
    window.addEventListener('resize',paint,{passive:true});
    requestAnimationFrame(paint);
  }
  function animate(now){
    frame=0;
    if(!dialog.open||document.hidden||media.matches||!spinning)return;
    if(now-last>=33){yaw=(yaw+Math.min(now-last,80)*.0005)%TAU;last=now;draw();}frame=requestAnimationFrame(animate);
  }
  function setAuto(value){
    spinning=Boolean(value)&&!media.matches;
    auto.setAttribute('aria-pressed',String(spinning));cancelAnimationFrame(frame);frame=0;
    if(spinning&&dialog.open&&!document.hidden){last=performance.now();frame=requestAnimationFrame(animate);}
  }
  function rotateBy(dx,dy){if(spinning)setAuto(false);yaw=(yaw+dx)%TAU;pitch=clamp(pitch+dy,-1.35,1.35);draw();}
  openers.forEach(button=>button.addEventListener('click',()=>{
    returnFocus=button;translate();dialog.showModal();
    if(!ctx){canvas.hidden=true;document.getElementById('lcLeafFallback').hidden=false;dialog.querySelector('.lc-canvas-caption').hidden=true;dialog.querySelector('.lc-leaf-controls').hidden=true;close.focus();return;}
    draw();
    if(typeof ResizeObserver!=='undefined'){resizeObserver=new ResizeObserver(draw);resizeObserver.observe(canvas);}
    close.focus();
  }));
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{setAuto(false);resizeObserver?.disconnect();resizeObserver=null;drag=null;returnFocus.focus();});
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  document.getElementById('lcResetLeaf').addEventListener('click',()=>{setAuto(false);yaw=-.42;pitch=.20;draw();});
  for(const button of dialog.querySelectorAll('[data-lc-rotate]'))button.addEventListener('click',()=>{const [x,y]=button.dataset.lcRotate.split(',').map(Number);rotateBy(x,y);});
  auto.addEventListener('click',()=>setAuto(!spinning));
  canvas.addEventListener('keydown',e=>{const delta={ArrowLeft:[-.2,0],ArrowRight:[.2,0],ArrowUp:[0,.2],ArrowDown:[0,-.2]}[e.key];if(delta){e.preventDefault();rotateBy(...delta);}});
  canvas.addEventListener('pointerdown',e=>{if(drag||e.button!==0)return;setAuto(false);drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;rotateBy((e.clientX-drag.x)*.012,(e.clientY-drag.y)*.012);drag.x=e.clientX;drag.y=e.clientY;});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{if(drag?.id===e.pointerId)drag=null;});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;}else if(spinning)setAuto(true);});
  media.addEventListener?.('change',()=>{if(media.matches)setAuto(false);auto.disabled=media.matches;});
  auto.disabled=media.matches;
  window.addEventListener('resize',draw,{passive:true});
})();
