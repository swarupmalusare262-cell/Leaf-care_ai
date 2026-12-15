"use strict";
const $=id=>document.getElementById(id);
let data=null,staffKey="",busy=false;
const message=(text)=>{$("message").textContent=text};
async function api(path,body,staff=false){
 const headers={};if(body!==undefined)headers["Content-Type"]="application/json";if(staff)headers["X-Studio-Key"]=staffKey;
 const res=await fetch("/api/studio"+path,{method:body===undefined?"GET":"POST",headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const out=await res.json().catch(()=>({}));if(!res.ok){const e=new Error(typeof out.detail==="string"?out.detail:"Request failed.");e.status=res.status;throw e;}return out;
}
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function entry(container,text){const n=node("div",undefined,"entry");n.append(node("p",text));container.append(n);return n;}
function clear(id){$(id).replaceChildren();return $(id);}
function action(parent,label,fn){const b=node("button",label,"outline");b.type="button";b.onclick=()=>run(fn);parent.append(b);}
async function run(fn){if(busy)return;busy=true;message("");try{await fn();}catch(e){message(e.message);}finally{busy=false;}}
function bind(id,fn){$(id).onsubmit=e=>{e.preventDefault();const form=e.currentTarget;const values=Object.fromEntries(new FormData(form));run(()=>fn(values,form));};}
function tab(id){document.querySelectorAll(".panel").forEach(p=>p.hidden=p.id!==id);document.querySelectorAll("[data-tab]").forEach(b=>{b.classList.toggle("active",b.dataset.tab===id);b.setAttribute("aria-pressed",b.dataset.tab===id?"true":"false")});}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>tab(b.dataset.tab));tab("overview");
const dateText=s=>new Date(s).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
function render(){
 $("welcome").textContent="Welcome, "+data.user.name+".";
 $("banner").textContent=data.settings.persistent?"Demo membership platform. No live billing.":"Public demo: temporary storage may reset. Use fictional details only.";
 $("membership").textContent=data.user.plan==="none"?"No plan":data.user.plan.toUpperCase()+" · DEMO";$("daysStat").textContent=data.profile.days+" days";$("logStat").textContent=data.progress.length;
 Object.entries(data.profile).forEach(([k,v])=>{$("profileForm").elements[k].value=v});
 let c=clear("notices");if(!data.notices.length)entry(c,"No notifications yet.");data.notices.forEach(x=>entry(c,x.body+" · "+dateText(x.created*1000)));
 c=clear("workouts");data.plan.workout.forEach(x=>{const a=node("article",undefined,"tile");a.append(node("small","DAY "+x.day),node("h3",x.title));x.exercises.forEach(v=>a.append(node("p","• "+v)));const done=data.completed.includes(x.day);action(a,done?"✓ Completed — undo":"Mark complete",async()=>{await api("/completion",{day:x.day,done:!done});await refresh()});c.append(a)});
 $("completionSummary").textContent=data.completed.filter(x=>x<=data.profile.days).length+" of "+data.profile.days+" sessions completed this week (starting "+data.week+", UTC).";
 $("workoutNote").textContent=data.plan.workout_note||"No individual coach notes yet.";
 $("nutritionNote").textContent=data.plan.nutrition_note||"No individual coach notes yet.";
 c=clear("meals");data.plan.nutrition.forEach(x=>entry(c,x));
 c=clear("progressList");if(!data.progress.length)entry(c,"No entries yet.");data.progress.forEach(x=>{const n=entry(c,x.day+" · "+x.kg+" kg"+(x.note?" · "+x.note:""));action(n,"Delete",async()=>{await api("/progress/"+x.id+"/delete",{});await refresh()})});
 renderChart();
 c=clear("slots");if(!data.slots.length)entry(c,"No available appointments. Staff can add demo slots.");data.slots.forEach(x=>{const n=entry(c,dateText(x.starts));action(n,"Book demo",async()=>{await api("/book/"+x.id,{});await refresh();message("Demo appointment booked.")})});
 c=clear("bookings");if(!data.bookings.length)entry(c,"No bookings yet.");data.bookings.forEach(x=>{const n=entry(c,dateText(x.starts));if(new Date(x.starts)>new Date())action(n,"Cancel",async()=>{await api("/book/"+x.id+"/cancel",{});await refresh()})});
 c=clear("videos");if(!data.videos.length)entry(c,"No video links yet. Staff can add approved resources.");data.videos.forEach(x=>{const n=entry(c,x.title);const a=node("a","Watch video ↗");a.href=x.url;a.target="_blank";a.rel="noopener noreferrer";n.append(a)});
 $("assistantMode").textContent=data.settings.ai?"AI provider configured.":"Built-in guidance is available. Connect an AI API to enable AI-generated answers.";
 $("payBtn").disabled=!data.settings.razorpay;$("payStatus").textContent=data.settings.razorpay?"Razorpay test mode enabled.":"Test checkout unavailable until database and test keys are configured.";
 $("recurringBtn").disabled=!data.settings.recurring;
 $("recurringSync").disabled=!data.settings.recurring||!data.recurring;
 $("recurringCancel").disabled=!data.settings.recurring||!data.recurring;
 $("recurringStatus").textContent=data.recurring?("Test subscription: "+data.recurring.plan+" — "+data.recurring.status):data.settings.recurring?"Ready for test subscription checkout.":"Requires test API keys, monthly plan IDs and persistent storage.";
 $("emailStart").disabled=!data.settings.email;$("verifyForm").hidden=!data.settings.email;$("emailDisable").hidden=!data.settings.verified;$("emailStatus").textContent=data.settings.verified?"Email updates enabled.":data.settings.email?"Verify your email to opt in.":"SMTP and persistent storage are not configured.";
}
function renderChart(){
 const c=clear("progressChart"), points=[...data.progress].reverse();
 if(points.length<2){c.append(node("p","Add two or more entries to see your weight trend.","muted"));return;}
 const values=points.map(p=>p.kg),min=Math.min(...values),max=Math.max(...values),spread=Math.max(max-min,1);
 const W=640,H=200,ns="http://www.w3.org/2000/svg";
 const svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 640 200");svg.setAttribute("role","img");svg.setAttribute("aria-label","Weight trend, "+points.length+" entries, from "+values[0]+" to "+values[values.length-1]+" kilograms.");
 const line=document.createElementNS(ns,"polyline");
 line.setAttribute("points",values.map((v,i)=>(24+i*(W-48)/(values.length-1))+","+(H-26-(v-min)*(H-52)/spread)).join(" "));
 line.setAttribute("fill","none");line.setAttribute("stroke","#b9f54a");line.setAttribute("stroke-width","3");svg.append(line);
 c.append(node("h4","Weight history"),svg,node("p",points[0].day+" · "+values[0]+" kg → "+points[points.length-1].day+" · "+values[values.length-1]+" kg","muted"));
}
async function refresh(){data=await api("");$("workspace").hidden=false;$("signin").hidden=true;render();}
bind("profileForm",async v=>{v.days=Number(v.days);await api("/profile",v);await refresh();message("Preferences saved.")});
$("progressForm").elements.day.value=new Date().toISOString().slice(0,10);
bind("progressForm",async(v,f)=>{v.kg=Number(v.kg);await api("/progress",v);f.elements.note.value="";f.elements.kg.value="";await refresh();message("Entry saved.")});
bind("calcForm",async v=>{const age=Number(v.age),h=Number(v.height),w=Number(v.weight),bmi=w/((h/100)**2),bmr=10*w+6.25*h-5*age+Number(v.sex),maint=bmr*Number(v.activity);$("calcResult").textContent="BMI: "+bmi.toFixed(1)+". Estimated maintenance energy: about "+Math.round(maint/50)*50+" kcal/day. This is a rough equation-based estimate, not a dietary prescription."});
bind("askForm",async v=>{const res=await api("/ask",v);$("answer").textContent=res.mode+"\n\n"+res.answer});
$("emailStart").onclick=()=>run(async()=>{await api("/email/start",{});message("Verification code sent to your registered email.")});
bind("verifyForm",async v=>{await api("/email/verify",v);await refresh();message("Email verified.")});
$("emailDisable").onclick=()=>run(async()=>{await api("/email/disable",{});await refresh();message("Email updates disabled.")});
async function loadCheckout(){if(window.Razorpay)return;await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://checkout.razorpay.com/v1/checkout.js";s.onload=resolve;s.onerror=()=>reject(new Error("Checkout script unavailable."));document.head.append(s)});}
bind("paymentForm",async v=>{if(!data.settings.razorpay)throw Error("Test mode is not configured.");await loadCheckout();const order=await api("/payment/order",v);const checkout=new window.Razorpay({key:order.key,order_id:order.order_id,amount:order.amount,currency:order.currency,name:"FORMLAB TEST",description:"One-time test payment. No real charge.",handler:r=>run(async()=>{await api("/payment/verify",{order_id:r.razorpay_order_id,payment_id:r.razorpay_payment_id,signature:r.razorpay_signature});await refresh();message("Test payment verified. No real charge.")})});checkout.open();});
bind("recurringForm",async v=>{
 if(!data.settings.recurring)throw Error("Test subscriptions are not configured.");
 await loadCheckout();const order=await api("/recurring/create",v);
 const checkout=new window.Razorpay({key:order.key,subscription_id:order.subscription_id,name:"FORMLAB TEST",description:"Test recurring membership — no real charge",handler:()=>run(async()=>{await api("/recurring/refresh",{});await refresh();message("Test subscription status refreshed from Razorpay.")})});
 checkout.open();await refresh();
});
$("recurringSync").onclick=()=>run(async()=>{await api("/recurring/refresh",{});await refresh();message("Test status refreshed.")});
$("recurringCancel").onclick=()=>run(async()=>{if(!confirm("Cancel the recurring test subscription?"))return;await api("/recurring/cancel",{});await refresh();message("Test subscription cancellation checked.")});
async function showStaff(){
 const s=await api("/staff",undefined,true);$("staffPanel").hidden=false;$("staffRole").textContent="Role: "+s.role;const stats=clear("staffStats");for(const [label,value] of [["CLIENTS IN SCOPE",s.clients.length],["DEMO MEMBERSHIPS",s.clients.filter(x=>x.plan!=="none").length],["BOOKED SLOTS",s.slots.filter(x=>x.booked).length]]){const a=node("article");a.append(node("small",label),node("strong",String(value)));stats.append(a)}const c=clear("clients");if(!s.clients.length)entry(c,"No clients in this staff scope.");
 s.clients.forEach(x=>{const n=entry(c,x.name+" · "+x.plan+" · "+(x.assigned?"Assigned":"Unassigned"));if(s.role==="admin")action(n,x.assigned?"Unassign coach":"Assign coach",async()=>{await api("/staff/assign",{user_id:x.id,assigned:!x.assigned},true);await showStaff()});const f=node("form",undefined,"studio-form");const w=node("textarea"),d=node("textarea");w.maxLength=4000;d.maxLength=4000;w.value=x.workout;d.value=x.nutrition;const wl=node("label","Workout notes"),dl=node("label","Nutrition notes");wl.append(w);dl.append(d);const b=node("button","Save coach notes","primary");f.append(wl,dl,b);f.onsubmit=e=>{e.preventDefault();run(async()=>{await api("/staff/notes",{user_id:x.id,workout:w.value,nutrition:d.value},true);message("Coach notes saved.")})};n.append(f)});
 const slots=clear("staffSlots");s.slots.forEach(x=>entry(slots,dateText(x.starts)+" · "+(x.booked?"Booked":"Available")));
}
bind("staffForm",async(v,f)=>{staffKey=v.key;f.reset();try{await showStaff()}catch(e){staffKey="";$("staffPanel").hidden=true;throw e}});
$("staffLock").onclick=()=>{staffKey="";$("staffPanel").hidden=true;clear("clients");clear("staffSlots");clear("staffStats");message("Staff dashboard locked.")};
bind("slotForm",async(v,f)=>{const starts=new Date(v.starts);if(!Number.isFinite(starts.getTime()))throw Error("Invalid date.");await api("/staff/slots",{starts:starts.toISOString()},true);await showStaff();await refresh();f.reset();message("Slot created.")});
bind("videoForm",async(v,f)=>{await api("/staff/videos",v,true);await refresh();f.reset();message("Video added.")});
refresh().catch(e=>{if(e.status===401){$("signin").hidden=false;$("banner").textContent="Sign in to continue."}else message(e.message)});
