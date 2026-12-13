"""Opaque, immutable trial snapshots. No usernames or credentials in URLs."""
import hashlib
import os
import re
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

import psycopg
from flask import Flask, request, abort, jsonify

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 500000
origin = 'https://saathi-help-india.onrender.com'
expiry = datetime(2027, 1, 12, 0, tzinfo=timezone.utc)
rates = defaultdict(deque)
lock = threading.Lock()

def connect():
    return psycopg.connect(os.environ['DATABASE_URL'], connect_timeout=8)

with connect() as db:
    db.execute('CREATE TABLE IF NOT EXISTS snapshots (lookup text PRIMARY KEY, proof text NOT NULL, payload text NOT NULL)')

@app.after_request
def headers(response):
    response.headers.update({'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    return response

@app.get('/health')
def health():
    return {'ready':True}

@app.post('/vault')
def vault():
    if request.headers.get('Origin') != origin or not request.is_json:
        abort(403)
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    op = data.get('op')
    lookup = data.get('lookup')
    if op not in ('save','load','remove') or not isinstance(lookup,str) or not re.fullmatch('[a-f0-9]{64}',lookup):
        abort(400)
    now = time.monotonic()
    with lock:
        if len(rates)>4096:
            for k in list(rates):
                if rates[k][-1]<now-60:
                    del rates[k]
            if len(rates)>4096:
                abort(429)
        rate=rates[(request.headers.get('X-Forwarded-For','').split(',')[-1].strip() or request.remote_addr,op)]
        while rate and rate[0]<now-60:
            rate.popleft()
        if len(rate)>=(6 if op=='save' else 30):
            abort(429)
        rate.append(now)
    if datetime.now(timezone.utc)>=expiry:
        abort(410)
    with connect() as db:
        if op=='load':
            row=db.execute('SELECT payload FROM snapshots WHERE lookup=%s',(lookup,)).fetchone()
            if not row:
                abort(404)
            return jsonify(payload=row[0])
        proof=data.get('proof')
        if not isinstance(proof,str) or not re.fullmatch('[a-f0-9]{64}',proof):
            abort(400)
        if op=='remove':
            digest=hashlib.sha256(proof.encode()).hexdigest()
            if not db.execute('DELETE FROM snapshots WHERE lookup=%s AND proof=%s',(lookup,digest)).rowcount:
                abort(404)
            return {'removed':True}
        payload=data.get('payload')
        if not isinstance(payload,str) or not re.fullmatch('[a-zA-Z0-9+/=]{80,480000}',payload):
            abort(400)
        db.execute('LOCK TABLE snapshots IN SHARE ROW EXCLUSIVE MODE')
        if db.execute("SELECT pg_database_size(current_database())").fetchone()[0]>500000000:
            abort(507)
        if not db.execute('INSERT INTO snapshots VALUES (%s,%s,%s) ON CONFLICT DO NOTHING',(lookup,proof,payload)).rowcount:
            abort(409)
        return {'saved':True}
