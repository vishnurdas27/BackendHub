import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { googleClientId } from '../../lib/supabase';
import GoogleButton from '../GoogleButton/GoogleButton';
import './SignInPrompt.css';

// A card in the corner that asks visitors who aren't signed in to sign in
// with Google, once they've been reading for a while. It never blocks the
// page. "Not now" hides it for a few days; otherwise it shows at most once
// per browser tab.
const DELAY_MS = 40 * 1000;
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const SNOOZE_KEY = 'bh-signin-prompt';
const SHOWN_KEY = 'bh-signin-prompt-shown';
// Pages where it would be in the way: signing in already, or reading the
// privacy policy and terms (including just after deleting an account).
const QUIET_PATHS = ['/login', '/privacy', '/terms'];

function snoozed() {
  try {
    const at = Number(localStorage.getItem(SNOOZE_KEY));
    return Boolean(at) && Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

function shownThisTab() {
  try { return sessionStorage.getItem(SHOWN_KEY) === '1'; } catch { return false; }
}

export default function SignInPrompt() {
  const { user, authLoading, canSignIn, signIn } = useAuth();
  const location = useLocation();
  // 'waiting' until the delay passes, then 'open', then 'closed' for good.
  const [stage, setStage] = useState(() => (snoozed() || shownThisTab() ? 'closed' : 'waiting'));
  const [busy, setBusy] = useState(false);

  const eligible = canSignIn && !authLoading && !user;
  const quiet = QUIET_PATHS.includes(location.pathname);

  useEffect(() => {
    if (stage !== 'waiting' || !eligible) return undefined;
    const timer = setTimeout(() => setStage('open'), DELAY_MS);
    return () => clearTimeout(timer);
  }, [stage, eligible]);

  const visible = stage === 'open' && eligible && !quiet;

  useEffect(() => {
    if (!visible) return;
    try { sessionStorage.setItem(SHOWN_KEY, '1'); } catch { /* storage blocked: may show again */ }
  }, [visible]);

  if (!visible) return null;

  const here = `${location.pathname}${location.search}${location.hash}`;
  function notNow() {
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* storage blocked */ }
    setStage('closed');
  }
  // Google's full-page sign-in: when there's no Google button to show, or
  // the browser blocked the button's popup. It comes back to this page.
  async function redirect() {
    setBusy(true);
    try { await signIn(here); } catch { setBusy(false); }
  }

  return (
    <aside className="sip" aria-labelledby="sip-title" onKeyDown={(e) => { if (e.key === 'Escape') notNow(); }}>
      <button type="button" className="sip-x" aria-label="Close" onClick={notNow}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
      <h2 id="sip-title">Save your progress</h2>
      <p>Sign in with Google to keep your studied topics, review deck and notes on every device. Reading stays free without an account.</p>
      {googleClientId
        ? <GoogleButton onPopupBlocked={redirect} />
        : <button type="button" className="btn primary sip-go" onClick={redirect} disabled={busy}>{busy ? 'Opening Google…' : 'Continue with Google'}</button>}
      <button type="button" className="sip-later" onClick={notNow}>Not now</button>
    </aside>
  );
}
