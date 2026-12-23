import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, takeNextPath } from '../../lib/supabase';

// Google sends the browser here via Supabase. The Supabase client swaps the
// code in the address for a session by itself (detectSessionInUrl); this page
// waits for that, then goes back to where the person started.
export default function AuthCallback() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const problem = params.get('error_description') || params.get('error');
  const [error, setError] = useState(problem || (supabase ? '' : 'Sign-in is not set up on this copy yet.'));

  useEffect(() => {
    if (!supabase || problem) return undefined;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      navigate(takeNextPath(), { replace: true });
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) finish();
    });
    supabase.auth.getSession().then(({ data: d }) => { if (d.session) finish(); });
    const timer = setTimeout(() => { if (!done) setError('Sign-in took too long. Please try again.'); }, 15000);
    return () => { data.subscription.unsubscribe(); clearTimeout(timer); };
  }, [navigate, problem]);

  return (
    <main className="page-state">
      {error ? (
        <>
          <h1>Sign-in didn't finish</h1>
          <p>{error}</p>
          <Link className="btn primary" to="/login">Try again</Link>
        </>
      ) : (
        <>
          <h1>Signing you in…</h1>
          <p>One moment while Google hands you back.</p>
        </>
      )}
    </main>
  );
}
