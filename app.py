import os, hashlib, hmac, secrets, re, time
from pathlib import Path
from fastapi import FastAPI, Request, HTTPException, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, String, Integer, ForeignKey, select, delete
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session
from sqlalchemy.exc import IntegrityError

ROOT=Path(__file__).resolve().parent
PROD=os.getenv('APP_ENV')=='production'
HOSTED=os.getenv('RENDER')=='true' or PROD
url=os.getenv('DATABASE_URL')
if PROD and not url:
    raise RuntimeError('Set DATABASE_URL to a persistent PostgreSQL database in production.')
PERSISTENT=bool(url) and url.startswith(('postgres://','postgresql://','postgresql+psycopg://'))
url=url or ('sqlite:////tmp/formlab-demo.db' if HOSTED else f'sqlite:///{ROOT / "fitness.db"}')
if url.startswith('postgres://'): url='postgresql+psycopg://'+url[len('postgres://'):]
if url.startswith('postgresql://'): url='postgresql+psycopg://'+url[len('postgresql://'):]
engine=create_engine(url, pool_pre_ping=True, connect_args={'check_same_thread':False} if url.startswith('sqlite') else {})
class Base(DeclarativeBase): pass
class User(Base):
    __tablename__='users'
    id:Mapped[int]=mapped_column(primary_key=True)
    name:Mapped[str]=mapped_column(String(80))
    email:Mapped[str]=mapped_column(String(254), unique=True)
    password:Mapped[str]=mapped_column(String(160))
    plan:Mapped[str]=mapped_column(String(20), default='none')
class LoginSession(Base):
    __tablename__='sessions'
    token:Mapped[str]=mapped_column(String(64),primary_key=True)
    user_id:Mapped[int]=mapped_column(ForeignKey('users.id'))
    expires:Mapped[int]=mapped_column(Integer)
Base.metadata.create_all(engine)
app=FastAPI(title='FormLab Fitness',docs_url=None,redoc_url=None)
PLANS={'starter':499,'pro':999,'elite':1999}
COOKIE='formlab_session'
TTL=7*24*3600
def password_hash(password,salt=None):
    salt=salt or secrets.token_hex(16)
    return salt+':'+hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),600000).hex()
def token_hash(token): return hashlib.sha256(token.encode()).hexdigest()
def current(db,request):
    token=request.cookies.get(COOKIE,'')
    if not token or len(token)>128: return None
    row=db.get(LoginSession,token_hash(token))
    return db.get(User,row.user_id) if row and row.expires>time.time() else None
def public(user): return {'name':user.name,'email':user.email,'plan':user.plan,'billing':'demo'}
def set_session(db,user,response,request):
    old=request.cookies.get(COOKIE,'')
    if old and len(old)<=128: db.execute(delete(LoginSession).where(LoginSession.token==token_hash(old)))
    db.execute(delete(LoginSession).where(LoginSession.expires<=int(time.time())))
    raw=secrets.token_urlsafe(32)
    db.add(LoginSession(token=token_hash(raw),user_id=user.id,expires=int(time.time())+TTL))
    db.commit()
    response.set_cookie(COOKIE,raw,max_age=TTL,httponly=True,secure=HOSTED,samesite='strict')
class Credentials(BaseModel):
    email:str=Field(max_length=254)
    password:str=Field(min_length=8,max_length=128)
class Register(Credentials):
    name:str=Field(min_length=1,max_length=80)
class Plan(BaseModel):
    plan:str=Field(max_length=20)
@app.middleware('http')
async def protections(request,call_next):
    if request.method=='POST' and request.url.path.startswith('/api/'):
        origin=request.headers.get('origin')
        expected=(os.getenv('PUBLIC_ORIGIN') or os.getenv('RENDER_EXTERNAL_URL') or str(request.base_url)).rstrip('/')
        if request.headers.get('sec-fetch-site')=='cross-site' or (origin and origin!=expected):
            return Response('Forbidden',status_code=403)
        if not request.headers.get('content-type','').lower().startswith('application/json'):
            return Response('JSON required',status_code=415)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Referrer-Policy']='same-origin'
    if request.url.path.startswith('/api/'): response.headers['Cache-Control']='no-store'
    return response
@app.get('/')
def home(): return FileResponse(ROOT/'static'/'index.html')
@app.get('/health')
def health():
    with engine.connect() as conn: conn.exec_driver_sql('SELECT 1')
    return {'status':'ok','storage':'postgresql' if PERSISTENT else 'temporary-demo','billing':'demo'}
@app.get('/api/me')
def me(request:Request):
    with Session(engine) as db:
        user=current(db,request)
        return {'user':public(user) if user else None}
@app.post('/api/register')
def register(data:Register,request:Request,response:Response):
    email=data.email.strip().lower(); name=data.name.strip()
    if not name or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email): raise HTTPException(400,'Enter a valid name and email.')
    with Session(engine) as db:
        user=User(name=name,email=email,password=password_hash(data.password),plan='none')
        db.add(user)
        try: db.flush(); set_session(db,user,response,request)
        except IntegrityError: db.rollback(); raise HTTPException(409,'Email already registered. Please sign in.')
        return {'user':public(user)}
@app.post('/api/login')
def login(data:Credentials,request:Request,response:Response):
    with Session(engine) as db:
        user=db.scalar(select(User).where(User.email==data.email.strip().lower()))
        stored=user.password if user else '0'*32+':'+'0'*64
        valid=hmac.compare_digest(password_hash(data.password,stored.split(':')[0]),stored)
        if not user or not valid: raise HTTPException(401,'Incorrect email or password.')
        set_session(db,user,response,request)
        return {'user':public(user)}
@app.post('/api/logout')
def logout(request:Request,response:Response):
    token=request.cookies.get(COOKIE,'')
    with Session(engine) as db:
        if token and len(token)<=128: db.execute(delete(LoginSession).where(LoginSession.token==token_hash(token))); db.commit()
    response.delete_cookie(COOKIE,secure=HOSTED,httponly=True,samesite='strict')
    return {'ok':True}
@app.post('/api/subscribe')
def subscribe(data:Plan,request:Request):
    if data.plan not in PLANS: raise HTTPException(400,'Choose a valid membership.')
    with Session(engine) as db:
        user=current(db,request)
        if not user: raise HTTPException(401,'Sign in first.')
        user.plan=data.plan; db.commit()
        return {'user':public(user)}
@app.post('/api/cancel')
def cancel(request:Request):
    with Session(engine) as db:
        user=current(db,request)
        if not user: raise HTTPException(401,'Sign in first.')
        user.plan='none'; db.commit()
        return {'user':public(user)}
from platform_features import install_features
install_features(app, engine, Base, User, current, public, PLANS, PERSISTENT, ROOT)
app.mount('/static',StaticFiles(directory=ROOT/'static'),name='static')
