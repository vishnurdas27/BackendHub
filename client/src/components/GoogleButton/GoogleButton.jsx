import { useEffect, useRef, useState } from 'react';
import { loadGoogleIdentity, makeNonce } from '../../lib/googleIdentity';
import { googleClientId, signInWithGoogleCredential } from '../../lib/supabase';
import './GoogleButton.css';

// Google's own "Continue with Google" button. Google returns an ID token to
// this page, which signs in to Supabase with it; the auth context then sees
// the new session (and the login page moves on).
export default function GoogleButton() {
  const slot = useRef(null);
  const [status, setStatus] = useState('loading'); // loading | ready | busy | failed
  const [error, setError] = useState('');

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
        google.accounts.id.renderButton(slot.current, {
          type: 'standard',
          theme: 'outline',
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
  }, []);

  return (
    <div className="gbtn">
      <div ref={slot} className={`gbtn-slot${status === 'loading' ? ' skeleton' : ''}`} hidden={status === 'busy' || status === 'failed'} />
      {status === 'busy' && <p className="gbtn-busy" role="status">Signing you in…</p>}
      {error && <p className="gbtn-error" role="alert">{error}</p>}
    </div>
  );
}
