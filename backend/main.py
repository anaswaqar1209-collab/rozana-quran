import os, json, re, logging
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, Header, HTTPException, Path
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from pywebpush import webpush, WebPushException
from supabase import create_client

load_dotenv()
E = os.environ
GOAL = int(E.get("DAILY_GOAL", 10))
API = "https://api.alquran.cloud/v1"
app = FastAPI(title="Rozana Quran API")
log = logging.getLogger("rozana")

@app.middleware("http")
async def catch_errors(request, call_next):
    """Har error JSON mein badle taake CORS header bhi lage aur frontend ko 'Failed to fetch' na dikhe."""
    try:
        return await call_next(request)
    except Exception:
        log.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Server mein masla aa gaya. Backend logs dekhein."})

app.add_middleware(CORSMiddleware, allow_origins=[E.get("FRONTEND_URL", "http://localhost:3000").rstrip("/")],
                   allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
                   allow_methods=["*"], allow_headers=["*"])

def setup_hint(err: Exception):
    text = str(err)
    if "PGRST205" in text or "Could not find the table" in text or "PGRST202" in text or "Could not find the function" in text:
        return "Database setup adhoora hai. Supabase Dashboard > SQL Editor mein backend/supabase.sql chalayein."
    if "permission denied for table" in text or "42501" in text:
        return "Database permissions missing hain. Supabase Dashboard > SQL Editor mein backend/supabase.sql dobara chalayein."
    return None

def run_db(fn):
    try:
        return fn()
    except Exception as err:
        hint = setup_hint(err)
        if hint:
            raise HTTPException(503, hint)
        raise

@lru_cache(maxsize=600)
def quran(path: str):
    r = httpx.get(API + path, timeout=30)
    if r.status_code != 200:
        raise HTTPException(502, "Quran API se jawab nahi aaya")
    return r.json()["data"]

@app.get("/quran/surahs")
def surahs():
    return quran("/surah")

@app.get("/quran/translations")
def translations():
    return quran("/edition?format=text&type=translation")

@app.get("/quran/surah/{n}")
def surah(n: int = Path(ge=1, le=114), tr: str = "ur.jalandhry"):
    if tr not in {e["identifier"] for e in translations()}:
        raise HTTPException(400, "Ghalat tarjuma")
    return quran(f"/surah/{n}/editions/quran-uthmani,{tr}")

def current(authorization: str = Header("")):
    """Token check karta hai; queries usi user ke naam se chalti hain (RLS)."""
    token = authorization.removeprefix("Bearer ")
    sb = create_client(E["SUPABASE_URL"], E["SUPABASE_ANON_KEY"])
    try:
        uid = sb.auth.get_user(token).user.id
    except Exception:
        raise HTTPException(401, "Dobara login karein")
    sb.postgrest.auth(token)
    return sb, uid

class Credentials(BaseModel):
    email: str
    password: str

class EmailOnly(BaseModel):
    email: str

def admin():
    return create_client(E["SUPABASE_URL"], E["SUPABASE_SERVICE_KEY"])

def clean_email(raw: str):
    email = raw.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(400, "Email sahi likhein")
    return email

def find_user(sb, email: str):
    page = 1
    while True:
        users = sb.auth.admin.list_users(page=page, per_page=1000)
        if not users:
            return None
        for u in users:
            if (u.email or "").lower() == email:
                return u
        if len(users) < 1000:
            return None
        page += 1

@app.post("/auth/signup")
def signup(b: Credentials):
    """Account seedha confirmed banta hai, koi email nahi jati (rate limit se bachne ke liye)."""
    email = clean_email(b.email)
    if len(b.password) < 6:
        raise HTTPException(400, "Password kam az kam 6 harf ka rakhein")
    sb = admin()
    try:
        sb.auth.admin.create_user({"email": email, "password": b.password, "email_confirm": True})
    except Exception as err:
        code = getattr(err, "code", "") or ""
        text = str(err).lower()
        if code in ("email_exists", "user_already_exists") or "already" in text or "exists" in text:
            raise HTTPException(409, "Ye email pehle se registered hai. Login karein.")
        raise HTTPException(400, "Account nahi ban paya. Dobara koshish karein.")
    return {"ok": True}

@app.post("/auth/exists")
def email_exists(b: EmailOnly):
    """Login error sahi batane ke liye: ye email registered hai ya nahi."""
    email = clean_email(b.email)
    return {"exists": find_user(admin(), email) is not None}

@app.post("/auth/confirm")
def confirm_email(b: Credentials):
    """Purane unconfirmed account ko bina email bheje confirm karta hai."""
    email = clean_email(b.email)
    sb = admin()
    u = find_user(sb, email)
    if u and not u.email_confirmed_at:
        sb.auth.admin.update_user_by_id(u.id, {"email_confirm": True})
    return {"ok": True}

def streak(days: dict, today: date):
    s, prev = 0, None
    for d in sorted(days):
        if days[d] < GOAL:
            continue
        gap = 0 if prev is None else (d - prev).days - 1
        s = s + 1 if gap == 0 or (gap <= 7 and days[d] >= GOAL * (gap + 1)) else 1
        prev = d
    done = days.get(today, 0)
    missed = max((today - prev).days - 1, 0) if prev else 0
    if missed > 7:
        return {"streak": 0, "need": GOAL, "done": done, "missed": 0}
    return {"streak": s, "need": GOAL * (missed + 1), "done": done, "missed": missed}

@app.get("/me")
def me(today: date, user=Depends(current)):
    sb, uid = user
    run_db(lambda: sb.table("profiles").upsert({"id": uid}, on_conflict="id", ignore_duplicates=True).execute())
    profile = run_db(lambda: sb.table("profiles").select("*").eq("id", uid).single().execute().data)
    rows = run_db(lambda: sb.table("days").select("day,ayahs").order("day", desc=True).limit(1000).execute().data)
    days = {date.fromisoformat(r["day"]): len(r["ayahs"]) for r in rows}
    history = [{"day": (today - timedelta(days=i)).isoformat(), "count": days.get(today - timedelta(days=i), 0)}
               for i in range(29, -1, -1)]
    return {"profile": profile, **streak(days, today), "goal": GOAL, "history": history}

class Read(BaseModel):
    day: date
    surah: int
    ayah: int

@app.post("/read")
def read(b: Read, user=Depends(current)):
    try:
        run_db(lambda: user[0].rpc("mark_read", {"p_day": b.day.isoformat(), "p_surah": b.surah, "p_ayah": b.ayah}).execute())
    except HTTPException:
        raise
    except Exception as err:
        if "ghalat tareekh" in str(err):
            raise HTTPException(400, "Sirf aaj ya pichhle din ki qirat save ho sakti hai")
        raise
    return {"ok": True}

class Update(BaseModel):
    bookmark_surah: int | None = None
    bookmark_ayah: int | None = None
    favorites: list[int] | None = None
    push_sub: dict | None = None

@app.patch("/me")
def update(b: Update, user=Depends(current)):
    sb, uid = user
    run_db(lambda: sb.table("profiles").update(b.model_dump(exclude_unset=True)).eq("id", uid).execute())
    return {"ok": True}

def due_users(sb, now=None):
    """Woh users jinka push subscription hai, 24 ghante se kuch nahi parha, aur 24 ghante mein reminder nahi gaya."""
    now = now or datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=24)
    rows = run_db(lambda: sb.table("profiles")
                  .select("id,push_sub,last_read_at,reminded_at")
                  .not_.is_("push_sub", "null").execute().data)
    def eligible(stamp):
        if not stamp:
            return True
        return datetime.fromisoformat(stamp.replace("Z", "+00:00")) < cutoff
    return [u for u in rows if eligible(u["last_read_at"]) and eligible(u["reminded_at"])]

@app.api_route("/cron/remind", methods=["GET", "POST"])
def remind(x_cron_secret: str = Header(""), authorization: str = Header("")):
    # Vercel Cron "Authorization: Bearer <CRON_SECRET>" bhejta hai; Supabase pg_cron "x-cron-secret" bhej sakta hai
    secret = E.get("CRON_SECRET")
    if not secret or (x_cron_secret != secret and authorization.removeprefix("Bearer ").strip() != secret):
        raise HTTPException(401)
    sb = admin()
    users = due_users(sb)
    payload = json.dumps({
        "title": "Rozana Quran",
        "body": "Aaj ka Quran parhna baqi hai. Apni streak qaim rakhein.",
        "url": "/",
    })
    sent = 0
    for u in users:
        try:
            webpush(u["push_sub"], payload, vapid_private_key=E["VAPID_PRIVATE"],
                    vapid_claims={"sub": E.get("VAPID_SUBJECT", "mailto:you@example.com")},
                    timeout=10, ttl=86400)
            run_db(lambda: sb.table("profiles")
                   .update({"reminded_at": datetime.now(timezone.utc).isoformat()})
                   .eq("id", u["id"]).execute())
            sent += 1
        except WebPushException as err:
            if err.response is not None and err.response.status_code in (404, 410):
                run_db(lambda: sb.table("profiles").update({"push_sub": None}).eq("id", u["id"]).execute())
            else:
                log.warning("Reminder push failed for %s: %s", u["id"], err)
        except Exception:
            log.exception("Reminder failed for %s", u["id"])
    return {"sent": sent}
