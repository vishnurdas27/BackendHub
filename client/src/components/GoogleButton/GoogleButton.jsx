import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { loadGoogleIdentity, makeNonce } from '../../lib/googleIdentity';
import { googleClientId, signInWithGoogleCredential } from '../../lib/supabase';
import { useTheme } from '../../utils/theme';
import './GoogleButton.css';

// Google's own "Continue with Google" button. Google returns an ID token to
// this page, which signs in to Supabase with it; the auth context then sees
// the new session (and the login page moves on).
//
// The button signs in through a popup window. When the browser blocks it,
// Google only logs to the console and the button seems to do nothing, so
// this watches for a blocked popup and calls onPopupBlocked, which starts
// the full-page sign-in instead.
export default function GoogleButton({ onPopupBlocked }) {
  const slot = useRef(null);
  const [status, setStatus] = useState('loading'); // loading | ready | busy | failed
  const [error, setError] = useState('');
  const popupBlocked = useEffectEvent(() => onPopupBlocked?.());
  const theme = useTheme();

  useEffect(() => {
    const realOpen = window.open;
    let reportedAt = 0;
    function watchedOpen(...args) {
      const win = realOpen.apply(window, args);
      const url = String(args[0] ?? '');
      // Google tries two windows for one click; report the click once.
      if ((!win || win.closed) && url.startsWith('https://accounts.google.com/') && Date.now() - reportedAt > 3000) {
        reportedAt = Date.now();
        popupBlocked();
      }
      return win;
    }
    window.open = watchedOpen;
    return () => {
      if (window.open === watchedOpen) window.open = realOpen;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadGoogleIdentity(), makeNonce()])
      .then(([google, nonce]) => {
        if (cancelled || !slot.current) return;
        google.accounts.id.initialize({
          client_id: googleClientId,
          nonce: nonce.hashed,
          context: 'signin',
          itp_support: true,
          callback: async ({ credential }) => {
            setStatus('busy');
            setError('');
            try {
              await signInWithGoogleCredential(credential, nonce.raw);
            } catch (err) {
              setStatus('ready');
              setError(err.message || "Sign-in didn't finish. Please try again.");
            }
          },
        });
        const width = Math.round(Math.min(400, Math.max(220, slot.current.offsetWidth)));
        slot.current.replaceChildren(); // the other theme's button, if any
        google.accounts.id.renderButton(slot.current, {
          type: 'standard',
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'center',
          width,
        });
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('failed');
        setError(err.message);
      });
    return () => { cancelled = true; };
  }, [theme]);

  return (
    <div className="gbtn">
      <div ref={slot} className={`gbtn-slot${status === 'loading' ? ' skeleton' : ''}`} hidden={status === 'busy' || status === 'failed'} />
      {status === 'busy' && <p className="gbtn-busy" role="status">Signing you in…</p>}
      {error && <p className="gbtn-error" role="alert">{error}</p>}
    </div>
  );
}
