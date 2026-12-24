import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { googleClientId, safeNextPath } from '../../lib/supabase';
import GoogleButton from '../../components/GoogleButton/GoogleButton';
import './LoginPage.css';

// Every "Sign in" link on the site comes here, with ?next= the page to go
// back to once signed in.
export default function LoginPage() {
  const { user, authLoading, canSignIn, signIn } = useAuth();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (authLoading) return null;
  if (user) return <Navigate to={next} replace />;

  // Supabase's redirect flow: the only way when no Google client ID is set,
  // and a backup when Google's button doesn't load.
  const startRedirect = async () => {
    setBusy(true);
    setError('');
    try {
      await signIn(next);
    } catch (err) {
      setError(err.message || 'Could not start Google sign-in.');
      setBusy(false);
    }
  };

  // Google's button needs a popup window; when the browser blocks it, go to
  // Google's sign-in page in this tab instead.
  const popupBlocked = () => {
    setNotice("This browser blocked Google's sign-in window, so Google's sign-in page opens here instead.");
    startRedirect();
  };

  return (
    <main className="login wrap">
      <div className="login-card">
        <span className="mark">BE</span>
        <h1>Sign in to Backend Hub</h1>
        <p>Your studied topics, review deck, quiz scores, notes and streak are saved to your account and follow you to every device.</p>
        {!canSignIn ? (
          <p className="login-note">Sign-in isn't set up on this copy yet: add the Supabase keys to <code>client/.env</code> (see <code>docs/SETUP.md</code>). You can still read everything.</p>
        ) : googleClientId ? (
          <>
            <GoogleButton onPopupBlocked={popupBlocked} />
            <button type="button" className="login-alt" onClick={startRedirect} disabled={busy}>
              {busy ? 'Opening Google…' : 'Button not working? Sign in another way'}
            </button>
          </>
        ) : (
          <button type="button" className="google-btn" onClick={startRedirect} disabled={busy}>
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            {busy ? 'Opening Google…' : 'Continue with Google'}
          </button>
        )}
        {notice && <p className="login-note" role="status">{notice}</p>}
        {error && <p className="login-error" role="alert">{error}</p>}
        {canSignIn && (
          <p className="login-legal">
            By signing in you agree to the <Link to="/terms">terms of use</Link>. The <Link to="/privacy">privacy
            policy</Link> says what's saved.
          </p>
        )}
        <Link to={next} className="login-skip">Keep reading without signing in</Link>
      </div>
    </main>
  );
}
