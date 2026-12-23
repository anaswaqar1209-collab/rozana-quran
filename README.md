<p align="center">
  <img src="frontend/public/logo.svg" width="110" alt="Rozana Quran logo" />
</p>

# Rozana Quran

Rozana Quran parhne ka simple PWA: daily goal, streak, 30-din ki history, bookmark, favorites, translation reader aur push reminders.

- **Frontend:** Next.js 15 (React 19) + Supabase Auth — `frontend/`
- **Backend:** FastAPI (Python) — `backend/`
- **Database / Auth:** Supabase Postgres + Auth
- **Push:** Web Push (VAPID) + service worker
- **Hosting:** Vercel (frontend + backend dono)

> Note: `.env` aur `.env.local` mein real secrets hote hain — inhe kabhi Git par commit na karein. Purane `.env.example` mein jo secrets expose hue the unhe rotate kar lena behtar hai.

## Live URLs

- **App (PWA):** https://rozana-quran.vercel.app
- **API (FastAPI):** https://rozana-quran-api.vercel.app
- **Repo:** https://github.com/anaswaqar1209-collab/rozana-quran

GitHub ke `main` branch par har push dono Vercel projects ko automatically redeploy karta hai.

## 1. Local Development

```bash
# Backend (port 8000)
cd backend
pip install -r requirements.txt
uvicorn main:app --reload

# Frontend (port 3000)
cd frontend
npm install
npm run dev
```

Env files:
- `backend/.env` — `backend/.env.example` dekh kar banayein
- `frontend/.env.local` — `frontend/.env.example` dekh kar banayein

Dev server chalte hue `npm run build` na chalayein (`.next` cache corrupt ho jata hai). Agar `webpack.cache` warning aaye to dev server band kar ke `frontend/.next` delete karein aur dobara `npm run dev` chalayein. Behtar hai project OneDrive folder se bahar rakhein.

## 2. Supabase Database Setup

Supabase Dashboard → **SQL Editor** → `backend/supabase.sql` ka poora content paste kar ke **Run** karein. Ye safe hai dobara chalane par bhi.

Ismein ye sab shamil hai:
- `profiles` aur `days` tables
- `authenticated` / `service_role` grants
- Row Level Security policies
- `mark_read(...)` function

## 3. Authentication

- Frontend par "Naya account banayein" → backend `/auth/signup` service role se account **seedha confirmed** banata hai. Koi confirmation email nahi jati (Supabase email rate limit se bachne ke liye).
- Login `supabase.auth.signInWithPassword` se hota hai. Purane unconfirmed accounts `/auth/confirm` se automatically confirm ho jate hain.
- Password kam az kam 6 characters.

## 4. Deployment (Vercel)

Ek hi GitHub repo se do Vercel projects bane hue hain:

| Project | Root Directory | Framework | URL |
|---|---|---|---|
| `rozana-quran` | `frontend` | Next.js | https://rozana-quran.vercel.app |
| `rozana-quran-api` | `backend` | FastAPI (Python) | https://rozana-quran-api.vercel.app |

Dono projects GitHub repo se connected hain — `main` par push = auto deploy. Manually deploy karne ke liye:

```bash
cd frontend && npx vercel --prod
cd backend  && npx vercel --prod
```

### Backend environment variables (Vercel project `rozana-quran-api`)

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon / publishable key |
| `SUPABASE_SERVICE_KEY` | Supabase secret / service role key |
| `FRONTEND_URL` | `https://rozana-quran.vercel.app` (CORS ke liye) |
| `VAPID_PRIVATE` | VAPID private key (frontend ke public key se match kare) |
| `VAPID_SUBJECT` | `mailto:apka@email.com` |
| `CRON_SECRET` | Lamba random secret (Vercel Cron isi ko Bearer token ke tor par bhejta hai) |
| `DAILY_GOAL` | Rozana ayat ka goal (jaise `3`) |

### Frontend environment variables (Vercel project `rozana-quran`)

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_KEY` | Supabase anon / publishable key |
| `NEXT_PUBLIC_API_URL` | `https://rozana-quran-api.vercel.app` |
| `NEXT_PUBLIC_VAPID_PUBLIC` | VAPID public key |

`NEXT_PUBLIC_*` variables build time par inline hote hain — change karne ke baad redeploy zaroori hai.

Deploy ke baad Supabase dashboard mein email/password auth on rahe (confirm email off rakhna behtar hai, warna signup email rate limit ho sakti hai — hamara backend signup email bhejta hi nahi).

## 5. Rozana Reminder (Push Notifications)

Reminder tab chalta hai jab user "Rozana reminder on karein" dabaye aur notification allow kare. Backend push bhejta hai un users ko jinka push subscription mojood ho, 24 ghante se qiraat na hui ho (ya `last_read_at` null ho), aur pichle 24 ghante mein reminder na gaya ho.

- **Vercel Cron (already configured):** `backend/vercel.json` mein daily `0 15 * * *` (15:00 UTC = Pakistan 8:00 PM) par `GET /cron/remind` scheduled hai. Vercel khud `Authorization: Bearer <CRON_SECRET>` header bhejta hai, jo backend accept karta hai.
- **Manual test:**
  ```bash
  curl https://rozana-quran-api.vercel.app/cron/remind -H "Authorization: Bearer YOUR-CRON-SECRET"
  ```
  Response: `{"sent": <count>}`. Bina secret ke `401`.
- **Optional alternative:** `backend/enable_reminder_cron.sql` Supabase `pg_cron` + `pg_net` se bhi yahi endpoint (`x-cron-secret` header ke sath) daily call kar sakta hai — Vercel Cron use kar rahe hain to iski zarurat nahi.

### Phone par test
- **Android Chrome:** https://rozana-quran.vercel.app kholein → login → "Rozana reminder on karein" → Allow. (App install prompt bhi milega.)
- **iPhone:** iOS 16.4+ par Safari → Share → **Add to Home Screen** → Home Screen se kholein → reminder on karein → Allow. Push notifications sirf home-screen PWA mein chalti hain.
- HTTPS mandatory hai; `http://localhost` par sirf PC browser par test hota hai.

## 6. API Overview

| Method | Endpoint | Kaam |
|---|---|---|
| GET | `/quran/surahs` | 114 surahs |
| GET | `/quran/translations` | Available translations |
| GET | `/quran/surah/{n}?tr=` | Arabic + translation |
| POST | `/auth/signup` | Confirmed account banana |
| POST | `/auth/confirm` | Unconfirmed account confirm karna |
| POST | `/auth/exists` | Email registered hai ya nahi (login error message ke liye) |
| GET | `/me?today=YYYY-MM-DD` | Profile, streak, 30-din history |
| PATCH | `/me` | Bookmark, favorites, push subscription update |
| POST | `/read` | Ayah read mark karna |
| GET/POST | `/cron/remind` | Due users ko push reminder (`Authorization: Bearer` ya `x-cron-secret`) |
