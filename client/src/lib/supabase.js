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

// When set, sign-in uses Google's own button (Google Identity Services):
// Google gives the sign-in to this site, which hands it to Supabase. Google
// then names this site, not <project-ref>.supabase.co, on its sign-in screen
// and in its "received this profile info" email. Without it, sign-in falls
// back to Supabase's redirect flow below.
export const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

// Signs in to Supabase with the ID token Google's button returned. `nonce` is
// the raw value whose hash was given to Google; Supabase checks they match,
// so a token taken from one sign-in can't be replayed in another.
export async function signInWithGoogleCredential(credential, nonce) {
  if (!supabase) throw new Error('Sign-in is not set up yet: add the Supabase keys to client/.env.');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce });
  if (error) throw error;
}

// Only paths on this site, never another origin.
export function safeNextPath(next) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

const NEXT_KEY = 'bh-after-sign-in';

// Redirect flow: opens Google sign-in. Supabase sends the browser back to /auth/callback,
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
  return safeNextPath(next);
}

export async function getAccessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
