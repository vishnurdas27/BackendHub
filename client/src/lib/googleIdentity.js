// Google Identity Services: Google's own "Sign in with Google" button.
// https://developers.google.com/identity/gsi/web

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let loading = null;

// Loads Google's script once per page; later calls share the same promise.
export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve(window.google);
        else reject(new Error('Google sign-in did not load.'));
      };
      script.onerror = () => {
        loading = null;
        script.remove();
        reject(new Error("Couldn't load Google sign-in. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

// A fresh random nonce, and its SHA-256 hash in hex. Google puts the hash in
// the ID token; Supabase gets the raw value and checks the two match.
export async function makeNonce() {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}
