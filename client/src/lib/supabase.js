import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Sign-in works only once client/.env has the Supabase project's URL and
// publishable key (docs/SETUP.md). Until then the site still opens, read-only.
export const supabaseConfigured = Boolean(url && key && !url.includes('<project-ref>'));

// Supabase is used for sign-in only. All data goes through the Express API,
// which checks the access token this client keeps (and refreshes) for us.
export const supabase = supabaseConfigured
  ? createClient(url, key, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

const NEXT_KEY = 'bh-after-sign-in';

// Opens Google sign-in. Supabase sends the browser back to /auth/callback,
// which then returns to `next` (kept in sessionStorage, so the redirect URL
// stays the one listed in Supabase).
export async function signInWithGoogle(next = window.location.pathname + window.location.hash) {
  if (!supabase) throw new Error('Sign-in is not set up yet: add the Supabase keys to client/.env.');
  sessionStorage.setItem(NEXT_KEY, next);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;
}

export function takeNextPath() {
  const next = sessionStorage.getItem(NEXT_KEY);
  sessionStorage.removeItem(NEXT_KEY);
  // Only paths on this site, never another origin.
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export async function getAccessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
