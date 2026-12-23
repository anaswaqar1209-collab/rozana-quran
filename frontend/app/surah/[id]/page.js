'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, today } from '../../../lib/api';

const errMsg = e => {
  if (e?.status === 422 || e?.status === 404) return 'Surah nahi mili. Number 1 se 114 ke darmiyan hona chahiye.';
  if (/fetch|network|rabta/i.test(e?.message || '')) return 'Server se rabta nahi hua. Backend chalu hai?';
  return e?.message || 'Kuch masla ho gaya.';
};

export default function Reader() {
  const n = Number(useParams().id);
  const [data, setData] = useState(null);
  const [editions, setEditions] = useState([]);
  const [tr, setTr] = useState(null);
  const [mark, setMark] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setTr(localStorage.getItem('tr') || 'ur.jalandhry');
    api('/quran/translations').then(setEditions).catch(() => {});
    api(`/me?today=${today()}`)
      .then(m => setMark(m.profile.bookmark_surah === n ? m.profile.bookmark_ayah : null))
      .catch(e => setError(errMsg(e)));
  }, [n, reload]);

  useEffect(() => {
    if (!tr) return;
    setError('');
    api(`/quran/surah/${n}?tr=${tr}`)
      .then(d => setData(d))
      .catch(e => { setData(null); setError(errMsg(e)); });
  }, [n, tr, reload]);

  useEffect(() => {
    if (!data) return;
    const a = new URLSearchParams(location.search).get('a');
    document.getElementById(`a${a}`)?.scrollIntoView();
    const timers = new Map();
    const stop = el => { clearTimeout(timers.get(el)); timers.delete(el); };
    // 3 second screen par rahe to ayat "parhi hui" save ho jati hai
    const ob = new IntersectionObserver(list => list.forEach(x => {
      const el = x.target;
      if (!(x.intersectionRatio >= .75 || x.intersectionRect.height > innerHeight / 2)) stop(el);
      else if (!timers.has(el)) timers.set(el, setTimeout(() => {
        if (document.hidden) return stop(el);
        api('/read', 'POST', { day: today(), surah: n, ayah: +el.dataset.a })
          .catch(e => { stop(el); setError(errMsg(e)); });
      }, 3000));
    }), { threshold: [0, .25, .5, .75, 1] });
    document.querySelectorAll('.ayah').forEach(el => ob.observe(el));
    return () => { ob.disconnect(); timers.forEach(clearTimeout); };
  }, [data, n]);

  async function bookmark(a) {
    try {
      await api('/me', 'PATCH', { bookmark_surah: n, bookmark_ayah: a });
      setMark(a);
      setError('');
      setNote(`Ayah ${a} par mark lag gaya.`);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  if (!data && error) return (
    <div className="center-state" role="alert">
      <h1 className="brand-title">Surah load nahi hui</h1>
      <p className="notice error">{error}</p>
      <div className="row center">
        <button type="button" className="btn primary" onClick={() => setReload(x => x + 1)}>Dobara koshish karein</button>
        <Link className="btn secondary" href="/">Wapas</Link>
      </div>
    </div>
  );

  if (!data) return (
    <div className="center-state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>Surah {n} load ho rahi hai…</p>
    </div>
  );

  const [ar, t] = data;
  const rtl = ['ur', 'fa', 'ar', 'ps', 'sd', 'ug', 'dv', 'ku'].includes(t.edition.language);
  const total = ar.numberOfAyahs || ar.ayahs.length;

  return (
    <>
      <header className="reader-top">
        <Link className="btn ghost small" href="/">← Wapas</Link>
        <div className="reader-title">
          <h1>{ar.name}</h1>
          <p className="muted small">{ar.number}. {ar.englishName} · {total} ayat · {ar.revelationType}</p>
        </div>
      </header>

      <div className="reader-controls">
        <label htmlFor="translation">Tarjuma</label>
        <select id="translation" value={tr || ''} onChange={e => { localStorage.setItem('tr', e.target.value); setTr(e.target.value); }}>
          {editions.map(e => <option key={e.identifier} value={e.identifier}>{e.language}: {e.englishName}</option>)}
        </select>
        <p className="muted tiny">Jis ayah par 3 second rukein, woh khud “parhi hui” save ho jati hai.</p>
      </div>

      {error && <p className="notice error" role="alert">{error}</p>}
      {note && <p className="notice" role="status" aria-live="polite">{note}</p>}

      {ar.ayahs.map((x, i) => {
        const marked = mark === x.numberInSurah;
        return (
          <article key={x.number} id={`a${x.numberInSurah}`} data-a={x.numberInSurah}
            className={`ayah${marked ? ' marked' : ''}`}>
            {marked && <span className="mark-badge">Mark</span>}
            <p className="ar" lang="ar" dir="rtl">
              {x.text} <span className="ayah-num">﴿{x.numberInSurah.toLocaleString('ar-EG')}﴾</span>
            </p>
            <p className="tr" dir={rtl ? 'rtl' : 'ltr'}>{t.ayahs[i].text}</p>
            <button type="button" className={`btn small ${marked ? 'active' : 'secondary'}`}
              onClick={() => bookmark(x.numberInSurah)} aria-pressed={marked}>
              {marked ? '✓ Mark yahan hai' : 'Yahan mark karein'}
            </button>
          </article>
        );
      })}

      <nav className="reader-nav" aria-label="Surah navigation">
        {n > 1
          ? <Link className="btn secondary" href={`/surah/${n - 1}`}>← Pichli surah</Link>
          : <span />}
        {n < 114 && <Link className="btn primary" href={`/surah/${n + 1}`}>Agli surah →</Link>}
      </nav>
    </>
  );
}
