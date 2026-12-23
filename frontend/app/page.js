'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, api, today } from '../lib/api';

const errorText = e => ({
  invalid_credentials: 'Email ya password ghalat hai.',
  email_not_confirmed: 'Email confirm nahi ho paya. Backend chalu kar ke dobara login karein.',
  user_already_exists: 'Ye email pehle se registered hai. Login karein.',
  email_exists: 'Ye email pehle se registered hai. Login karein.',
  weak_password: 'Password kam az kam 6 harf ka rakhein.',
  over_email_send_rate_limit: 'Email limit poori ho gayi hai. Thori der baad koshish karein.'
}[e?.code] || e?.message || 'Kuch masla ho gaya.');
const netMsg = e => /fetch|network|rabta/i.test(e?.message || '')
  ? 'Server se rabta nahi hua. Backend chalu hai?' : (e?.message || 'Kuch masla ho gaya.');
const fmtDay = iso => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const norm = v => String(v || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '');

function appTips() {
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return {
    device: 'iPhone / iPad',
    steps: [
      'Is page ko Safari mein kholein (agar doosre browser mein hain to).',
      'Neeche Share button (⬆️) dabayein.',
      '"Add to Home Screen" par tap karein, phir "Add".',
      'Ab Home Screen par Rozana Quran ka icon aa jayega — wahan se kholein.'
    ]
  };
  if (/Android/i.test(ua)) return {
    device: 'Android',
    steps: [
      'Chrome mein upar right ⋮ menu dabayein.',
      '"Install app" ya "Add to Home screen" chunein.',
      'Confirm karein — app Home Screen aur app list mein aa jayegi.'
    ]
  };
  return {
    device: 'Computer (Chrome / Edge)',
    steps: [
      'Address bar ke right side mein install icon (screen par teer) dabayein.',
      'Ya browser menu (⋮) → "Install Rozana Quran…" / "Apps" → "Install this site as an app".',
      'Firefox ya Safari par direct install support nahi — Chrome, Edge ya phone use karein.'
    ]
  };
}

function GetAppDialog({ installed, tips, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="getapp-title" aria-describedby="getapp-desc">
        <h2 id="getapp-title">Get App</h2>
        {installed || !tips ? (
          <p id="getapp-desc" className="small" style={{ marginTop: 8 }}>
            Rozana Quran app pehle se aap ke device par installed hai. Home Screen par icon se kholein.
          </p>
        ) : (
          <>
            <p id="getapp-desc" className="muted small" style={{ marginTop: 6 }}>
              App install karein — Home Screen par icon se ek tap mein khulega aur rozana reminder bhi milega.
            </p>
            <p className="eyebrow" style={{ marginTop: 16 }}>{tips.device}</p>
            <ol className="dialog-steps">
              {tips.steps.map(s => <li key={s}>{s}</li>)}
            </ol>
          </>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn primary" onClick={onClose} autoFocus>Theek hai</button>
        </div>
      </div>
    </div>
  );
}

function LoadingState({ text }) {
  return (
    <div className="center-state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

export default function Home() {
  const [session, setSession] = useState(undefined);
  const [me, setMe] = useState(null);
  const [meError, setMeError] = useState('');
  const [surahs, setSurahs] = useState([]);
  const [surahsLoading, setSurahsLoading] = useState(true);
  const [surahsError, setSurahsError] = useState('');
  const [q, setQ] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [msg, setMsg] = useState('');
  const [authBusy, setAuthBusy] = useState('');
  const [install, setInstall] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [getAppOpen, setGetAppOpen] = useState(false);
  const [getAppTips, setGetAppTips] = useState(null);

  useEffect(() => {
    navigator.serviceWorker?.register('/sw.js');
    const h = e => { e.preventDefault(); setInstall(e); };
    addEventListener('beforeinstallprompt', h);
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const syncInstalled = () => setInstalled(!!mq?.matches || window.navigator.standalone === true);
    syncInstalled();
    mq?.addEventListener?.('change', syncInstalled);
    addEventListener('appinstalled', syncInstalled);
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s));
    return () => {
      removeEventListener('beforeinstallprompt', h);
      mq?.removeEventListener?.('change', syncInstalled);
      removeEventListener('appinstalled', syncInstalled);
      data.subscription.unsubscribe();
    };
  }, []);

  const uid = session?.user.id;

  async function loadMe() {
    setMeError('');
    try {
      setMe(await api(`/me?today=${today()}`));
    } catch (e) {
      setMeError(netMsg(e));
    }
  }

  async function loadSurahs() {
    setSurahsLoading(true);
    setSurahsError('');
    try {
      setSurahs(await api('/quran/surahs'));
    } catch (e) {
      setSurahsError(netMsg(e));
    } finally {
      setSurahsLoading(false);
    }
  }

  useEffect(() => {
    if (!uid) {
      setMe(null);
      setMeError('');
      return;
    }
    loadMe();
    loadSurahs();
  }, [uid]);

  async function signIn(e) {
    e?.preventDefault();
    const em = email.trim().toLowerCase();
    if (!em || !password) return setMsg('Email aur password dono likhein.');
    setAuthBusy('login');
    setMsg('');
    try {
      let { error } = await supabase.auth.signInWithPassword({ email: em, password });
      if (error?.code === 'email_not_confirmed') {
        // Password sahi hai magar email confirm nahi tha: bina email bheje confirm karein
        await api('/auth/confirm', 'POST', { email: em, password }).catch(() => {});
        ({ error } = await supabase.auth.signInWithPassword({ email: em, password }));
      }
      if (error) {
        // Supabase dono cases mein "invalid_credentials" deta hai — backend se poochein account hai ya nahi
        if (error.code === 'invalid_credentials' || error.code === 'user_not_found') {
          const exists = await api('/auth/exists', 'POST', { email: em })
            .then(r => r.exists).catch(() => null);
          if (exists === false) { setMsg('Ye account maujood nahi. Pehle naya account banayein.'); return; }
        }
        setMsg(errorText(error));
      }
    } catch (err) {
      setMsg(netMsg(err));
    } finally {
      setAuthBusy('');
    }
  }

  async function signUp() {
    const em = email.trim().toLowerCase();
    if (!em || !password) return setMsg('Email aur password dono likhein.');
    if (password.length < 6) return setMsg('Password kam az kam 6 harf ka rakhein.');
    setAuthBusy('signup');
    setMsg('');
    try {
      await api('/auth/signup', 'POST', { email: em, password });
      const { error } = await supabase.auth.signInWithPassword({ email: em, password });
      if (error) setMsg(errorText(error));
    } catch (err) {
      setMsg(netMsg(err));
    } finally {
      setAuthBusy('');
    }
  }

  async function logout() {
    setMsg('');
    await supabase.auth.signOut();
  }

  async function toggleFavorite(n) {
    const f = me.profile.favorites || [];
    const favorites = f.includes(n) ? f.filter(x => x !== n) : [...f, n];
    const prev = me;
    setMe({ ...me, profile: { ...me.profile, favorites } });
    try {
      await api('/me', 'PATCH', { favorites });
    } catch (e) {
      setMe(prev);
      setMsg(netMsg(e));
    }
  }

  async function toggleReminder() {
    if (me.profile.push_sub) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
        await api('/me', 'PATCH', { push_sub: null });
        setMe({ ...me, profile: { ...me.profile, push_sub: null } });
        setMsg('Rozana reminder band ho gaya.');
      } catch (e) {
        setMsg(netMsg(e));
      }
      return;
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return setMsg('Is browser mein reminder support nahi hai.Phone par pehle Home Screen se app add karein.');
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return setMsg('Notification allow nahi hua. Browser settings se allow karein.');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC });
      await api('/me', 'PATCH', { push_sub: sub.toJSON() });
      setMe({ ...me, profile: { ...me.profile, push_sub: sub.toJSON() } });
      setMsg('Rozana reminder on ho gaya.');
    } catch {
      setMsg('Reminder on nahi hua.Phone par pehle Home Screen par add karein.');
    }
  }

  async function openGetApp() {
    if (installed) {
      setGetAppTips(null);
      setGetAppOpen(true);
      return;
    }
    if (install) {
      try {
        await install.prompt();
        const choice = await install.userChoice;
        if (choice?.outcome === 'accepted') setMsg('App install ho gayi — Home Screen par Rozana Quran ka icon mil jayega.');
      } catch {}
      setInstall(null);
      return;
    }
    setGetAppTips(appTips());
    setGetAppOpen(true);
  }

  const getAppDialog = getAppOpen
    ? <GetAppDialog installed={installed} tips={getAppTips} onClose={() => setGetAppOpen(false)} />
    : null;

  if (session === undefined) return <LoadingState text="Rozana Quran khul raha hai…" />;

  if (!session) return (
    <>
    <div className="auth-wrap">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-head">
          <img className="brand-logo" src="/logo.svg" alt="" width="80" height="80" />
          <h1 id="auth-title">Rozana Quran</h1>
          <p className="tagline">Thora parhein, magar roz parhein.</p>
        </div>
        <form onSubmit={signIn} aria-describedby="auth-help">
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" placeholder="apka@email.com" value={email}
              autoComplete="email" inputMode="email" required
              onChange={e => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="pw-wrap">
              <input id="password" type={showPw ? 'text' : 'password'} placeholder="Kam az kam 6 harf"
                value={password} autoComplete="current-password" required
                onChange={e => setPassword(e.target.value)} />
              <button type="button" className="pw-toggle" onClick={() => setShowPw(v => !v)}
                aria-pressed={showPw} aria-label={showPw ? 'Password chhupayein' : 'Password dikhayein'}>
                {showPw ? 'Chhupayein' : 'Dikhayein'}
              </button>
            </div>
          </div>
          {msg && <p className="notice error" role="alert">{msg}</p>}
          <div className="auth-actions">
            <button type="submit" className="btn primary block" disabled={!!authBusy}>
              {authBusy === 'login' ? 'Login ho raha hai…' : 'Login'}
            </button>
            <button type="button" className="btn secondary block" onClick={signUp} disabled={!!authBusy}>
              {authBusy === 'signup' ? 'Account ban raha hai…' : 'Naya account banayein'}
            </button>
          </div>
        </form>
        <p id="auth-help" className="auth-foot">Naya account foran ban jata hai — email confirm karne ki zarurat nahi.</p>
        <button type="button" className="btn ghost block get-app-auth" onClick={openGetApp}>
          Get App — phone par install karein
        </button>
      </section>
    </div>
    {getAppDialog}
    </>
  );

  if (!me) {
    if (meError) return (
      <div className="center-state" role="alert">
        <h1 className="brand-title">Data load nahi ho paya</h1>
        <p className="notice error">{meError}</p>
        <div className="row center">
          <button type="button" className="btn primary" onClick={loadMe}>Dobara koshish karein</button>
          <button type="button" className="btn secondary" onClick={logout}>Logout</button>
        </div>
      </div>
    );
    return <LoadingState text="Aap ka record load ho raha hai…" />;
  }

  const p = me.profile;
  const favorites = p.favorites || [];
  const goal = me.goal || 3;
  const need = me.need || goal;
  const done = me.done || 0;
  const progressPct = Math.min(100, Math.round((done / need) * 100));
  const history = me.history || [];
  const activeDays = history.filter(h => h.count > 0).length;
  const totalAyahs = history.reduce((sum, h) => sum + h.count, 0);
  const bestDay = history.reduce((m, h) => Math.max(m, h.count), 0);
  const todayKey = today();
  const bookmarkedSurah = surahs.find(s => s.number === p.bookmark_surah);
  const query = q.trim().toLowerCase();
  const list = surahs.filter(s => {
    if (onlyFav && !favorites.includes(s.number)) return false;
    if (!query) return true;
    return String(s.number) === query || norm(s.englishName).includes(norm(query)) ||
      norm(s.englishNameTranslation).includes(norm(query)) || (s.name || '').includes(q.trim());
  });

  return (
    <>
      <header className="topbar">
        <div className="topbar-id">
          <img className="topbar-logo" src="/logo.svg" alt="" width="48" height="48" />
          <div>
            <p className="eyebrow">Assalam-o-Alaikum</p>
            <h1 className="brand-title">Rozana Quran</h1>
            <p className="email">{session.user.email}</p>
          </div>
        </div>
        <button type="button" className="btn ghost small" onClick={logout}>Logout</button>
      </header>

      {msg && <p className="notice" role="status" aria-live="polite">{msg}</p>}

      <section className="hero-card" aria-labelledby="streak-heading">
        <p className="eyebrow" id="streak-heading">Aap ka silsila</p>
        <div className="streak-row">
          <div className="streak-num">
            <b>{me.streak}</b>
            <span>din ka streak</span>
          </div>
          <div className="streak-side">
            {me.missed > 0
              ? <p className="warning">Aap ne {me.missed} din chhore. Streak bachane ke liye aaj {need} ayat parhein.</p>
              : <p className="muted">{me.streak > 0 ? 'MashaAllah! Silsila jari rakhein.' : `Aaj se shuruat karein — bas ${goal} ayat.`}</p>}
          </div>
        </div>
        <div className="progress-head">
          <span>Aaj ki qiraat</span>
          <strong>{done} / {need} ayat</strong>
        </div>
        <div className="progress" role="progressbar" aria-label="Aaj ki qiraat ka goal"
          aria-valuemin="0" aria-valuemax={need}
          aria-valuenow={Math.min(done, need)} aria-valuetext={`${done} mein se ${need} ayat`}>
          <span style={{ width: `${progressPct}%` }} />
        </div>
        {done >= need
          ? <p className="success-note">MashaAllah! Aaj ka goal poora ho gaya.</p>
          : <p className="muted tiny" style={{ marginTop: 8 }}>Goal: rozana kam az kam {goal} ayat.</p>}
      </section>

      {p.bookmark_surah && p.bookmark_ayah ? (
        <section className="continue-card" aria-labelledby="continue-heading">
          <div>
            <p className="eyebrow">Aap ka mark</p>
            <h2 id="continue-heading">{bookmarkedSurah ? bookmarkedSurah.englishName : `Surah ${p.bookmark_surah}`}</h2>
            <p className="muted small">Surah {p.bookmark_surah} · Ayah {p.bookmark_ayah}</p>
          </div>
          <Link className="btn primary" href={`/surah/${p.bookmark_surah}?a=${p.bookmark_ayah}`}>
            Parhna jari rakhein →
          </Link>
        </section>
      ) : null}

      <div className="toolbar">
        <button type="button" className={`btn small ${p.push_sub ? 'active' : 'secondary'}`} onClick={toggleReminder}
          aria-pressed={!!p.push_sub}>
          <span className="status-dot" aria-hidden="true" />
          {p.push_sub ? 'Reminder on hai — band karein' : 'Rozana reminder on karein'}
        </button>
        <button type="button" className={`btn small ${installed ? 'active' : 'secondary'}`} onClick={openGetApp}>
          {installed ? 'App installed ✓' : 'Get App'}
        </button>
      </div>

      <section className="panel" aria-labelledby="history-heading">
        <div className="section-head">
          <div>
            <h2 id="history-heading">Pichle 30 din</h2>
            <p className="muted small">Har din ki qiraat ek nazar mein</p>
          </div>
        </div>
        <dl className="stats">
          <div><dt>Parhe hue din</dt><dd>{activeDays}<small> / 30</small></dd></div>
          <div><dt>Kul ayat</dt><dd>{totalAyahs}</dd></div>
          <div><dt>Behtareen din</dt><dd>{bestDay}<small> ayat</small></dd></div>
        </dl>
        <ol className="history-grid" aria-label="Pichle 30 din ka record, purane se aaj tak">
          {history.map(h => {
            const level = h.count === 0 ? 0 : h.count >= goal ? 2 : 1;
            const isToday = h.day === todayKey;
            return (
              <li key={h.day} className={`day-tile level-${level}${isToday ? ' is-today' : ''}`}
                aria-current={isToday ? 'date' : undefined}
                title={`${fmtDay(h.day)}: ${h.count} ayat${isToday ? ' (aaj)' : ''}`}>
                <span className="day-date">{isToday ? 'Aaj' : fmtDay(h.day)}</span>
                <span className="day-count"><strong>{h.count}</strong> ayat</span>
              </li>
            );
          })}
        </ol>
        <div className="legend" aria-hidden="true">
          <span><i className="swatch level-0" /> 0 ayat</span>
          <span><i className="swatch level-1" /> Goal se kam</span>
          <span><i className="swatch level-2" /> Goal poora</span>
        </div>
      </section>

      <section className="panel" aria-labelledby="surahs-heading">
        <div className="section-head">
          <div>
            <h2 id="surahs-heading">Surahein</h2>
            <p className="muted small">Naam ya number se dhoondein</p>
          </div>
          {!surahsLoading && !surahsError && <span className="count-pill" aria-label={`${list.length} surahein`}>{list.length}</span>}
        </div>

        <div className="search-row">
          <div style={{ flex: 1, minWidth: 180 }}>
            <label htmlFor="surah-search" className="sr-only">Surah ka naam ya number</label>
            <input id="surah-search" type="search" placeholder="Surah ka naam ya number…" value={q}
              autoComplete="off" onChange={e => setQ(e.target.value)} />
          </div>
          <label className="filter-chip">
            <input type="checkbox" checked={onlyFav} onChange={e => setOnlyFav(e.target.checked)} />
            <span>Sirf favorite ({favorites.length})</span>
          </label>
        </div>

        {surahsError && (
          <div className="empty-state" role="alert">
            <p>{surahsError}</p>
            <button type="button" className="btn secondary small" onClick={loadSurahs}>Surahein dobara load karein</button>
          </div>
        )}

        {surahsLoading && <p className="muted small" role="status">Surahein load ho rahi hain…</p>}

        {!surahsLoading && !surahsError && list.length === 0 && (
          <div className="empty-state">
            <p>{onlyFav && !query
              ? 'Abhi koi favorite nahi. Kisi surah ke star par tap kar ke favorite banayein.'
              : 'Koi surah nahi mili. Doosra naam ya number try karein.'}</p>
            <button type="button" className="btn secondary small" onClick={() => { setQ(''); setOnlyFav(false); }}>
              Filters saaf karein
            </button>
          </div>
        )}

        {!surahsLoading && !surahsError && list.length > 0 && (
          <ul className="surah-list">
            {list.map(s => {
              const fav = favorites.includes(s.number);
              return (
                <li className="surah" key={s.number}>
                  <span className="surah-number" aria-hidden="true">{s.number}</span>
                  <Link className="surah-link" href={`/surah/${s.number}`}>
                    <span className="surah-name">{s.englishName}</span>
                    <span className="surah-meta">{s.englishNameTranslation} · {s.numberOfAyahs} ayat</span>
                  </Link>
                  <span className="surah-ar" lang="ar" dir="rtl">{s.name}</span>
                  <button type="button" className={`fav-btn${fav ? ' active' : ''}`} onClick={() => toggleFavorite(s.number)}
                    aria-pressed={fav}
                    aria-label={fav ? `${s.englishName} favorite se hatayein` : `${s.englishName} favorite mein add karein`}>
                    {fav ? '★' : '☆'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {getAppDialog}
    </>
  );
}
