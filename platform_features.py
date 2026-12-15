"""Advanced, test-only fitness studio. No live payment processing."""
import os, re, time, hmac, hashlib, secrets, json, base64, smtplib, ssl, threading
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from urllib.request import Request as URLRequest, urlopen
from urllib.parse import urlparse
from fastapi import Request, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import String, Integer, Float, Text, ForeignKey, select, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, Session
from sqlalchemy.exc import IntegrityError

def install_features(app, engine, Base, User, current, public, plans, persistent, root):
    class Profile(Base):
        __tablename__="studio_profiles"
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),primary_key=True)
        goal: Mapped[str]=mapped_column(String(30),default="general")
        level: Mapped[str]=mapped_column(String(20),default="beginner")
        days: Mapped[int]=mapped_column(Integer,default=3)
        preference: Mapped[str]=mapped_column(String(20),default="balanced")
        workout_note: Mapped[str]=mapped_column(Text,default="")
        nutrition_note: Mapped[str]=mapped_column(Text,default="")
        assigned: Mapped[int]=mapped_column(Integer,default=0)
    class Progress(Base):
        __tablename__="studio_progress"
        id: Mapped[int]=mapped_column(primary_key=True)
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),index=True)
        day: Mapped[str]=mapped_column(String(10))
        kg: Mapped[float]=mapped_column(Float)
        note: Mapped[str]=mapped_column(String(250),default="")
    class Slot(Base):
        __tablename__="studio_slots"
        id: Mapped[int]=mapped_column(primary_key=True)
        starts: Mapped[str]=mapped_column(String(32),unique=True)
        user_id: Mapped[int|None]=mapped_column(ForeignKey("users.id"),nullable=True,index=True)
    class Video(Base):
        __tablename__="studio_videos"
        id: Mapped[int]=mapped_column(primary_key=True)
        title: Mapped[str]=mapped_column(String(100))
        url: Mapped[str]=mapped_column(String(500))
    class Notice(Base):
        __tablename__="studio_notices"
        id: Mapped[int]=mapped_column(primary_key=True)
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),index=True)
        body: Mapped[str]=mapped_column(String(300))
        created: Mapped[int]=mapped_column(Integer)
    class EmailPref(Base):
        __tablename__="studio_email"
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),primary_key=True)
        verified: Mapped[int]=mapped_column(Integer,default=0)
        code_hash: Mapped[str]=mapped_column(String(64),default="")
        expires: Mapped[int]=mapped_column(Integer,default=0)
        last_sent: Mapped[int]=mapped_column(Integer,default=0)
    class Payment(Base):
        __tablename__="studio_test_payments"
        order_id: Mapped[str]=mapped_column(String(80),primary_key=True)
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),index=True)
        plan: Mapped[str]=mapped_column(String(20))
        amount: Mapped[int]=mapped_column(Integer)
        payment_id: Mapped[str|None]=mapped_column(String(80),unique=True,nullable=True)
    class Completion(Base):
        __tablename__="studio_completion"
        __table_args__=(UniqueConstraint("user_id","week","day"),)
        id: Mapped[int]=mapped_column(primary_key=True)
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),index=True)
        week: Mapped[str]=mapped_column(String(10))
        day: Mapped[int]=mapped_column(Integer)
    class RecurringTest(Base):
        __tablename__="studio_recurring_tests"
        user_id: Mapped[int]=mapped_column(ForeignKey("users.id"),primary_key=True)
        subscription_id: Mapped[str]=mapped_column(String(80),unique=True)
        plan: Mapped[str]=mapped_column(String(20))
        status: Mapped[str]=mapped_column(String(30),default="created")
    Base.metadata.create_all(engine)
    class CompletionInput(BaseModel):
        day:int=Field(ge=1,le=5)
        done:bool
    class ProfileInput(BaseModel):
        goal:str=Field(max_length=30)
        level:str=Field(max_length=20)
        days:int=Field(ge=2,le=5)
        preference:str=Field(max_length=20)
    class ProgressInput(BaseModel):
        day:str=Field(max_length=10)
        kg:float=Field(ge=25,le=350,allow_inf_nan=False)
        note:str=Field(default="",max_length=250)
    class SlotInput(BaseModel):
        starts:str=Field(max_length=40)
    class VideoInput(BaseModel):
        title:str=Field(min_length=1,max_length=100)
        url:str=Field(max_length=500)
    class AssignInput(BaseModel):
        user_id:int
        assigned:bool
    class NoteInput(BaseModel):
        user_id:int
        workout:str=Field(max_length=4000)
        nutrition:str=Field(max_length=4000)
    class AskInput(BaseModel):
        question:str=Field(min_length=1,max_length=600)
    class CodeInput(BaseModel):
        code:str=Field(min_length=6,max_length=6)
    class OrderInput(BaseModel):
        plan:str=Field(max_length=20)
    class VerifyInput(BaseModel):
        order_id:str=Field(max_length=80)
        payment_id:str=Field(max_length=80)
        signature:str=Field(max_length=128)
    lock=threading.Lock()
    limits={}
    def limit(key, n, span):
        now=time.monotonic()
        with lock:
            if len(limits)>10000:
                for k in list(limits):
                    if limits[k][0]<now: limits.pop(k,None)
            end,count=limits.get(key,(now+span,0))
            if end<now: end,count=now+span,0
            if count>=n: raise HTTPException(429,"Too many requests. Try again later.")
            limits[key]=(end,count+1)
    def auth(db,request):
        user=current(db,request)
        if not user: raise HTTPException(401,"Sign in first.")
        return user
    def week_key():
        today=datetime.now(timezone.utc).date()
        return (today-timedelta(days=today.weekday())).isoformat()
    @app.middleware("http")
    async def auth_throttle(request,call_next):
        if request.method=="POST" and request.url.path in ("/api/login","/api/register"):
            ip=request.client.host if request.client else "unknown"
            try: limit(("auth",ip,request.url.path),30,300)
            except HTTPException:
                from fastapi.responses import JSONResponse
                return JSONResponse({"detail":"Too many attempts. Try again in a few minutes."},status_code=429)
        return await call_next(request)
    def staff(db,request,admin=False):
        user=auth(db,request)
        ip=request.client.host if request.client else "unknown"
        limit(("staff",user.id,ip),60,60)
        token=request.headers.get("x-studio-key","")
        if not token or len(token)>256: raise HTTPException(403,"Staff access is required.")
        for role,var in (("admin","STUDIO_ADMIN_KEY"),("coach","STUDIO_COACH_KEY")):
            secret=os.getenv(var,"")
            if len(secret)>=24 and hmac.compare_digest(token,secret):
                if admin and role!="admin": raise HTTPException(403,"Admin access is required.")
                return role
        raise HTTPException(403,"Invalid or unconfigured staff access.")
    def profile(db,uid):
        p=db.get(Profile,uid)
        if not p:
            p=Profile(user_id=uid,goal="general",level="beginner",days=3,preference="balanced",workout_note="",nutrition_note="",assigned=0)
            db.add(p)
        return p
    def alert(db,uid,body):
        db.add(Notice(user_id=uid,body=body,created=int(time.time())))
    def email_ready():
        return persistent and all(os.getenv(k) for k in ("SMTP_HOST","SMTP_USER","SMTP_PASSWORD","SMTP_FROM"))
    def send_email(address,subject,body):
        if not email_ready(): return False
        try:
            msg=EmailMessage()
            msg["From"]=os.environ["SMTP_FROM"]; msg["To"]=address; msg["Subject"]=subject
            msg.set_content(body)
            with smtplib.SMTP_SSL(os.environ["SMTP_HOST"],int(os.getenv("SMTP_PORT","465")),timeout=8,context=ssl.create_default_context()) as smtp:
                smtp.login(os.environ["SMTP_USER"],os.environ["SMTP_PASSWORD"]); smtp.send_message(msg)
            return True
        except Exception: return False
    def notify_email(uid,body):
        with Session(engine) as db:
            pref=db.get(EmailPref,uid); user=db.get(User,uid)
            if pref and pref.verified and user: send_email(user.email,"FORMLAB studio update",body)
    def plan_for(p):
        days=[
            ("Full-body A",["Chair squat","Wall or incline push-up","Supported row","Easy walk"]),
            ("Full-body B",["Hip hinge practice","Step-up","Bird dog","Gentle mobility"]),
            ("Full-body C",["Supported split squat","Light press","Band row","Easy walk"]),
            ("Optional movement",["Comfortable walk","Gentle stretching"]),
            ("Optional technique",["Practice bodyweight movements","Easy mobility"])
        ]
        if p.goal=="mobility": days=[("Mobility and easy movement",["Gentle joint circles","Comfortable walk","Supported balance","Relaxed stretching"])]*5
        if p.goal=="endurance": days=[("Easy conditioning",["Comfortable walk or cycle","Gentle warm-up","Cool-down"]),("Strength foundation",["Chair squat","Wall push-up","Supported row"])]*3
        if p.goal=="strength" and p.level=="experienced": days[0]=("Strength technique",["Squat variation","Push variation","Row variation","Core stability"])
        meals={"balanced":["Breakfast: oats or poha with fruit and curd","Lunch: dal, rice or roti, vegetables and curd","Dinner: vegetables, whole grains and a protein source"],
               "vegetarian":["Breakfast: idli and sambar or oats and curd","Lunch: dal or chana, roti, vegetables","Dinner: tofu or paneer, vegetables and rice"],
               "vegan":["Breakfast: oats, fortified soy milk and fruit","Lunch: rajma, rice and vegetables","Dinner: tofu or chickpeas, whole grains and greens"]}
        return {"workout":[{"day":i+1,"title":x[0],"exercises":x[1]} for i,x in enumerate(days[:p.days])],
                "nutrition":meals[p.preference],"workout_note":p.workout_note,"nutrition_note":p.nutrition_note}
    def razor_ready():
        return persistent and os.getenv("RAZORPAY_KEY_ID","").startswith("rzp_test_") and bool(os.getenv("RAZORPAY_KEY_SECRET"))
    def recurring_ready():
        return razor_ready() and all(os.getenv("RAZORPAY_PLAN_"+k.upper(),"").startswith("plan_") for k in plans)
    def refresh_recurring(row):
        remote=razor("subscriptions/"+row.subscription_id)
        if remote.get("id")!=row.subscription_id: raise HTTPException(502,"Invalid subscription response.")
        row.status=str(remote.get("status","unknown"))[:30]
        return row.status
    def remote_json(url, payload=None, headers=None):
        request=URLRequest(url,data=json.dumps(payload).encode() if payload is not None else None,headers={"Content-Type":"application/json",**(headers or {})})
        try:
            with urlopen(request,timeout=12) as res: return json.loads(res.read(1000000))
        except Exception: raise HTTPException(502,"External service unavailable. Please try later.")
    def razor(path,payload=None):
        if not razor_ready(): raise HTTPException(503,"Razorpay test mode requires a persistent database and test keys.")
        cred=base64.b64encode((os.environ["RAZORPAY_KEY_ID"]+":"+os.environ["RAZORPAY_KEY_SECRET"]).encode()).decode()
        return remote_json("https://api.razorpay.com/v1/"+path,payload,{"Authorization":"Basic "+cred})
    @app.get("/studio")
    def studio(): return FileResponse(root/"static"/"studio.html")
    @app.get("/api/studio")
    def overview(request:Request):
        with Session(engine) as db:
            u=auth(db,request); p=profile(db,u.id); db.commit()
            logs=db.scalars(select(Progress).where(Progress.user_id==u.id).order_by(Progress.day.desc(),Progress.id.desc()).limit(100)).all()
            notices=db.scalars(select(Notice).where(Notice.user_id==u.id).order_by(Notice.id.desc()).limit(20)).all()
            available=db.scalars(select(Slot).where(Slot.user_id==None,Slot.starts>datetime.now(timezone.utc).isoformat()).order_by(Slot.starts).limit(40)).all()
            bookings=db.scalars(select(Slot).where(Slot.user_id==u.id).order_by(Slot.starts.desc()).limit(40)).all()
            videos=db.scalars(select(Video).order_by(Video.id.desc()).limit(100)).all()
            pref=db.get(EmailPref,u.id)
            completed=db.scalars(select(Completion.day).where(Completion.user_id==u.id,Completion.week==week_key())).all()
            recurring=db.get(RecurringTest,u.id)
            return {"user":public(u),"profile":{"goal":p.goal,"level":p.level,"days":p.days,"preference":p.preference},"plan":plan_for(p),"progress":[{"id":x.id,"day":x.day,"kg":x.kg,"note":x.note} for x in logs],
                "completed":list(completed),"week":week_key(),"recurring":{"plan":recurring.plan,"status":recurring.status} if recurring else None,"notices":[{"body":x.body,"created":x.created} for x in notices],"slots":[{"id":x.id,"starts":x.starts} for x in available],"bookings":[{"id":x.id,"starts":x.starts} for x in bookings],"videos":[{"title":x.title,"url":x.url} for x in videos],
                "settings":{"persistent":persistent,"email":email_ready(),"verified":bool(pref and pref.verified),"razorpay":razor_ready(),"recurring":recurring_ready(),"ai":bool(os.getenv("OPENAI_API_KEY") and os.getenv("OPENAI_MODEL")),"staff":bool(os.getenv("STUDIO_ADMIN_KEY") or os.getenv("STUDIO_COACH_KEY"))}}
    @app.post("/api/studio/profile")
    def save_profile(data:ProfileInput,request:Request):
        if data.goal not in ("general","strength","endurance","mobility") or data.level not in ("beginner","experienced") or data.preference not in ("balanced","vegetarian","vegan"): raise HTTPException(400,"Choose a valid preference.")
        with Session(engine) as db:
            u=auth(db,request); p=profile(db,u.id)
            for k,v in data.model_dump().items(): setattr(p,k,v)
            db.commit()
            return {"ok":True}
    @app.post("/api/studio/completion")
    def completion(data:CompletionInput,request:Request):
        with Session(engine) as db:
            u=auth(db,request); p=profile(db,u.id)
            if data.day>p.days: raise HTTPException(400,"This day is outside your weekly plan.")
            limit(("completion",u.id),60,3600)
            item=db.scalar(select(Completion).where(Completion.user_id==u.id,Completion.week==week_key(),Completion.day==data.day))
            if data.done and not item:
                db.add(Completion(user_id=u.id,week=week_key(),day=data.day))
            elif not data.done and item: db.delete(item)
            try: db.commit()
            except IntegrityError: db.rollback()
            return {"ok":True}
    @app.post("/api/studio/progress")
    def log_progress(data:ProgressInput,request:Request):
        try: day=datetime.strptime(data.day,"%Y-%m-%d").date()
        except ValueError: raise HTTPException(400,"Choose a valid date.")
        if day>datetime.now(timezone.utc).date(): raise HTTPException(400,"Choose today or an earlier date.")
        with Session(engine) as db:
            u=auth(db,request); limit(("progress",u.id),20,3600)
            db.add(Progress(user_id=u.id,day=day.isoformat(),kg=data.kg,note=data.note.strip())); db.commit()
            return {"ok":True}
    @app.post("/api/studio/progress/{entry_id}/delete")
    def remove_progress(entry_id:int,request:Request):
        with Session(engine) as db:
            u=auth(db,request); item=db.get(Progress,entry_id)
            if not item or item.user_id!=u.id: raise HTTPException(404,"Entry not found.")
            db.delete(item); db.commit(); return {"ok":True}
    @app.post("/api/studio/book/{slot_id}")
    def book(slot_id:int,request:Request):
        from sqlalchemy import update
        with Session(engine) as db:
            u=auth(db,request); limit(("book",u.id),10,3600)
            result=db.execute(update(Slot).where(Slot.id==slot_id,Slot.user_id==None,Slot.starts>datetime.now(timezone.utc).isoformat()).values(user_id=u.id))
            if result.rowcount!=1: raise HTTPException(409,"This slot is no longer available.")
            uid=u.id; alert(db,uid,"Demo coaching appointment booked."); db.commit()
        notify_email(uid,"Your demo coaching appointment was booked. Visit your studio for details.")
        return {"ok":True}
    @app.post("/api/studio/book/{slot_id}/cancel")
    def unbook(slot_id:int,request:Request):
        from sqlalchemy import update
        with Session(engine) as db:
            u=auth(db,request)
            result=db.execute(update(Slot).where(Slot.id==slot_id,Slot.user_id==u.id,Slot.starts>datetime.now(timezone.utc).isoformat()).values(user_id=None))
            if result.rowcount!=1: raise HTTPException(404,"Upcoming appointment not found.")
            uid=u.id; alert(db,uid,"Demo appointment cancelled."); db.commit()
        notify_email(uid,"Your demo coaching appointment was cancelled.")
        return {"ok":True}
    @app.get("/api/studio/staff")
    def staff_overview(request:Request):
        with Session(engine) as db:
            role=staff(db,request)
            users=db.scalars(select(User).order_by(User.id.desc()).limit(200)).all() if role=="admin" else db.scalars(select(User).join(Profile,Profile.user_id==User.id).where(Profile.assigned==1).order_by(User.id.desc()).limit(200)).all()
            slots=db.scalars(select(Slot).order_by(Slot.starts.desc()).limit(100)).all()
            return {"role":role,"clients":[{"id":u.id,"name":u.name,"plan":u.plan,"assigned":bool((p:=db.get(Profile,u.id)) and p.assigned),"workout":p.workout_note if p else "","nutrition":p.nutrition_note if p else ""} for u in users],"slots":[{"id":s.id,"starts":s.starts,"booked":s.user_id is not None} for s in slots]}
    @app.post("/api/studio/staff/assign")
    def assign(data:AssignInput,request:Request):
        with Session(engine) as db:
            staff(db,request,True)
            if not db.get(User,data.user_id): raise HTTPException(404,"Client not found.")
            p=profile(db,data.user_id); p.assigned=int(data.assigned); db.commit(); return {"ok":True}
    @app.post("/api/studio/staff/notes")
    def notes(data:NoteInput,request:Request):
        with Session(engine) as db:
            role=staff(db,request)
            if not db.get(User,data.user_id): raise HTTPException(404,"Client not found.")
            p=profile(db,data.user_id)
            if role=="coach" and not p.assigned: raise HTTPException(403,"Client not assigned.")
            p.workout_note=data.workout.strip(); p.nutrition_note=data.nutrition.strip()
            alert(db,data.user_id,"Your coach has updated your training or nutrition notes."); db.commit()
        notify_email(data.user_id,"Your coaching notes were updated. Sign in to your studio to view them.")
        return {"ok":True}
    @app.post("/api/studio/staff/slots")
    def add_slot(data:SlotInput,request:Request):
        try:
            start=datetime.fromisoformat(data.starts.replace("Z","+00:00"))
            if start.tzinfo is None: raise ValueError()
            start=start.astimezone(timezone.utc).replace(microsecond=0)
            if start<=datetime.now(timezone.utc): raise ValueError()
        except ValueError: raise HTTPException(400,"Choose a future date and time.")
        with Session(engine) as db:
            staff(db,request)
            db.add(Slot(starts=start.isoformat()))
            try: db.commit()
            except IntegrityError: raise HTTPException(409,"This slot already exists.")
            return {"ok":True}
    @app.post("/api/studio/staff/videos")
    def add_video(data:VideoInput,request:Request):
        url=urlparse(data.url)
        if url.scheme!="https" or url.hostname not in ("www.youtube.com","youtube.com","youtu.be","vimeo.com","www.vimeo.com") or url.username or url.password: raise HTTPException(400,"Use an HTTPS YouTube or Vimeo video link.")
        with Session(engine) as db:
            staff(db,request); db.add(Video(title=data.title.strip(),url=data.url)); db.commit(); return {"ok":True}
    @app.post("/api/studio/email/start")
    def email_start(request:Request):
        if not email_ready(): raise HTTPException(503,"Email is not configured.")
        with Session(engine) as db:
            u=auth(db,request); limit(("email",u.id),3,3600)
            pref=db.get(EmailPref,u.id)
            if pref and pref.last_sent>int(time.time())-120: raise HTTPException(429,"Try again in two minutes.")
            if not pref: pref=EmailPref(user_id=u.id); db.add(pref)
            code=str(secrets.randbelow(900000)+100000)
            pref.code_hash=hashlib.sha256(code.encode()).hexdigest(); pref.expires=int(time.time())+600; pref.last_sent=int(time.time()); db.commit()
            if not send_email(u.email,"Verify your FORMLAB email","Your verification code is "+code+". It expires in 10 minutes. Ignore this message if you did not request it."): raise HTTPException(502,"Email delivery failed.")
            return {"ok":True}
    @app.post("/api/studio/email/verify")
    def email_verify(data:CodeInput,request:Request):
        with Session(engine) as db:
            u=auth(db,request); limit(("emailverify",u.id),5,600); p=db.get(EmailPref,u.id)
            if not p or p.expires<int(time.time()) or not hmac.compare_digest(p.code_hash,hashlib.sha256(data.code.encode()).hexdigest()): raise HTTPException(400,"Invalid or expired code.")
            p.verified=1; p.code_hash=""; p.expires=0; db.commit(); return {"ok":True}
    @app.post("/api/studio/email/disable")
    def email_disable(request:Request):
        with Session(engine) as db:
            u=auth(db,request); p=db.get(EmailPref,u.id)
            if p: p.verified=0; p.code_hash=""; p.expires=0; db.commit()
            return {"ok":True}
    @app.post("/api/studio/ask")
    def ask(data:AskInput,request:Request):
        with Session(engine) as db:
            u=auth(db,request); limit(("ask",u.id),10,3600)
        q=data.question.lower()
        if any(x in q for x in ("chest pain","faint","can't breathe","cannot breathe","suicide","self harm")):
            return {"answer":"Stop exercising. If symptoms are severe or you feel in immediate danger, seek urgent medical help. Do not rely on this tool.","mode":"Safety message"}
        if os.getenv("OPENAI_API_KEY") and os.getenv("OPENAI_MODEL"):
            out=remote_json("https://api.openai.com/v1/chat/completions",{"model":os.environ["OPENAI_MODEL"],"messages":[{"role":"system","content":"You are a general fitness education assistant for adults, not a doctor or dietitian. Give concise safe guidance, no diagnosis, no personalized restrictive diets, no dangerous supplements or training through pain. For minors, pregnancy, medical conditions, injuries or eating disorders recommend professional guidance. Do not ask for or retain identifying or medical information."},{"role":"user","content":data.question}],"max_completion_tokens":350},{"Authorization":"Bearer "+os.environ["OPENAI_API_KEY"]})
            try: return {"answer":out["choices"][0]["message"]["content"],"mode":"AI assistant"}
            except (KeyError,IndexError,TypeError): raise HTTPException(502,"AI did not return an answer.")
        reply="Start with comfortable, manageable activity, build up gradually, and include rest days. Ask about strength, mobility, recovery, or nutrition habits."
        if any(x in q for x in ("protein","diet","food","nutrition")): reply="Include a variety of vegetables, fruit, whole grains and protein foods. Eat regular balanced meals and drink water. A registered dietitian can tailor advice to your needs."
        elif any(x in q for x in ("rest","recover","sleep")): reply="Allow recovery between hard sessions, maintain regular sleep, and avoid training through pain or illness."
        elif any(x in q for x in ("strength","muscle","workout")): reply="Begin with two or three manageable strength sessions per week. Learn technique, use a comfortable load, and increase gradually with rest."
        return {"answer":reply,"mode":"Built-in guide (not AI)"}
    @app.post("/api/studio/payment/order")
    def order(data:OrderInput,request:Request):
        if data.plan not in plans: raise HTTPException(400,"Invalid plan.")
        with Session(engine) as db:
            u=auth(db,request); limit(("order",u.id),5,3600)
            amount=plans[data.plan]*100
            remote=razor("orders",{"amount":amount,"currency":"INR","receipt":"fl_"+secrets.token_hex(12)})
            oid=remote.get("id","")
            if not re.fullmatch(r"order_[A-Za-z0-9]+",oid) or remote.get("amount")!=amount: raise HTTPException(502,"Invalid checkout response.")
            db.add(Payment(order_id=oid,user_id=u.id,plan=data.plan,amount=amount)); db.commit()
            return {"order_id":oid,"amount":amount,"currency":"INR","key":os.environ["RAZORPAY_KEY_ID"]}
    @app.post("/api/studio/payment/verify")
    def verify(data:VerifyInput,request:Request):
        if not razor_ready(): raise HTTPException(503,"Razorpay test mode unavailable.")
        if not re.fullmatch(r"pay_[A-Za-z0-9]+",data.payment_id): raise HTTPException(400,"Invalid payment reference.")
        with Session(engine) as db:
            u=auth(db,request); limit(("verify",u.id),10,3600)
            p=db.get(Payment,data.order_id)
            if not p or p.user_id!=u.id: raise HTTPException(404,"Order not found.")
            sig=hmac.new(os.environ["RAZORPAY_KEY_SECRET"].encode(),(p.order_id+"|"+data.payment_id).encode(),hashlib.sha256).hexdigest()
            if not hmac.compare_digest(sig,data.signature): raise HTTPException(400,"Invalid payment signature.")
            if p.payment_id:
                if p.payment_id!=data.payment_id: raise HTTPException(409,"Order already verified.")
                return {"ok":True,"mode":"test"}
            payment=razor("payments/"+data.payment_id)
            if payment.get("order_id")!=p.order_id or payment.get("amount")!=p.amount or payment.get("currency")!="INR" or payment.get("status")!="captured": raise HTTPException(409,"Test payment has not been captured.")
            p.payment_id=data.payment_id; alert(db,u.id,"Razorpay test payment verified. No real membership charge."); db.commit()
            return {"ok":True,"mode":"test"}

    @app.post("/api/studio/recurring/create")
    def create_recurring(data:OrderInput,request:Request):
        if not recurring_ready(): raise HTTPException(503,"Configure persistent storage, Razorpay test keys, and monthly test plan IDs.")
        if data.plan not in plans: raise HTTPException(400,"Invalid plan.")
        with Session(engine) as db:
            u=auth(db,request); limit(("recurring_create",u.id),3,3600)
            # Serialize creation for each user in PostgreSQL.
            db.execute(select(User.id).where(User.id==u.id).with_for_update())
            row=db.get(RecurringTest,u.id)
            if row:
                status=refresh_recurring(row); db.commit()
                if status not in ("cancelled","completed","expired"):
                    raise HTTPException(409,"An existing test subscription must be cancelled or completed first.")
            plan_id=os.environ["RAZORPAY_PLAN_"+data.plan.upper()]
            remote_plan=razor("plans/"+plan_id)
            item=remote_plan.get("item",{})
            if remote_plan.get("period")!="monthly" or remote_plan.get("interval")!=1 or item.get("amount")!=plans[data.plan]*100 or item.get("currency")!="INR":
                raise HTTPException(409,"The configured test plan does not match the advertised monthly price.")
            remote=razor("subscriptions",{"plan_id":plan_id,"total_count":12,"quantity":1,"customer_notify":0})
            sid=remote.get("id","")
            if not re.fullmatch(r"sub_[A-Za-z0-9]+",sid): raise HTTPException(502,"Invalid subscription response.")
            if not row:
                row=RecurringTest(user_id=u.id,subscription_id=sid,plan=data.plan,status="created"); db.add(row)
            else:
                row.subscription_id=sid; row.plan=data.plan; row.status="created"
            db.commit()
            return {"subscription_id":sid,"key":os.environ["RAZORPAY_KEY_ID"]}
    @app.post("/api/studio/recurring/refresh")
    def sync_recurring(request:Request):
        if not recurring_ready(): raise HTTPException(503,"Test billing is not configured.")
        with Session(engine) as db:
            u=auth(db,request); limit(("recurring_sync",u.id),30,3600)
            row=db.get(RecurringTest,u.id)
            if not row: raise HTTPException(404,"No test subscription.")
            status=refresh_recurring(row); db.commit()
            return {"status":status}
    @app.post("/api/studio/recurring/cancel")
    def cancel_recurring(request:Request):
        if not recurring_ready(): raise HTTPException(503,"Test billing is not configured.")
        with Session(engine) as db:
            u=auth(db,request); limit(("recurring_cancel",u.id),10,3600)
            row=db.get(RecurringTest,u.id)
            if not row: raise HTTPException(404,"No test subscription.")
            status=refresh_recurring(row)
            if status not in ("cancelled","completed","expired"):
                razor("subscriptions/"+row.subscription_id+"/cancel",{"cancel_at_cycle_end":0})
                status=refresh_recurring(row)
            db.commit()
            return {"status":status}
    @app.post("/webhooks/razorpay-test")
    async def test_webhook(request:Request):
        secret=os.getenv("RAZORPAY_WEBHOOK_SECRET","")
        if not recurring_ready() or not secret: raise HTTPException(503,"Test webhook is not configured.")
        body=await request.body()
        if len(body)>200000: raise HTTPException(413,"Payload too large.")
        sig=request.headers.get("x-razorpay-signature","")
        expected=hmac.new(secret.encode(),body,hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig,expected): raise HTTPException(400,"Invalid webhook signature.")
        try: event=json.loads(body)
        except ValueError: raise HTTPException(400,"Invalid JSON.")
        if not str(event.get("event","")).startswith("subscription."): return {"ok":True}
        sid=event.get("payload",{}).get("subscription",{}).get("entity",{}).get("id","")
        # Re-read authoritative provider status; duplicate/out-of-order events are harmless.
        # No real access entitlement or customer charges are activated by this test webhook.
        from starlette.concurrency import run_in_threadpool
        def reconcile():
            with Session(engine) as db:
                row=db.scalar(select(RecurringTest).where(RecurringTest.subscription_id==sid).with_for_update())
                if row: refresh_recurring(row); db.commit()
        await run_in_threadpool(reconcile)
        return {"ok":True}
