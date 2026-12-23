import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost', process.env.NEXT_PUBLIC_SUPABASE_KEY || 'missing');
export const today = () => new Date().toLocaleDateString('en-CA');
export async function api(path, method = 'GET', body) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(process.env.NEXT_PUBLIC_API_URL + path, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` }
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const d = j.detail;
    const msg = typeof d === 'string' ? d
      : Array.isArray(d) ? d.map(x => x?.msg).filter(Boolean).join(', ')
      : d && typeof d === 'object' ? (d.message || '') : '';
    const err = Error(msg || 'Server se rabta nahi hua');
    err.status = r.status;
    throw err;
  }
  return r.json();
}
