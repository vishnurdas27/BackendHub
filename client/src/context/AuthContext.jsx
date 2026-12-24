import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import api, { errorMessage } from '../api/axios';
import { supabase, supabaseConfigured, signInWithGoogle } from '../lib/supabase';

const AuthContext = createContext(null);

// Sign-in is Supabase (Google) in the browser. The session lives in Supabase's
// client; the profile (name, picture, last topic) comes from our API, which
// also proves the server accepts the token.
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(supabaseConfigured);
  const [profileState, setProfileState] = useState({ userId: null, profile: null, error: '' });

  useEffect(() => {
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    api.get('/auth/me')
      .then(({ data }) => {
        if (!cancelled) setProfileState({ userId, profile: data, error: '' });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) {
          // The server refused the token (expired, or the API points at a
          // different Supabase project). Start again from signed out.
          setProfileState({ userId, profile: null, error: 'The server could not verify your sign-in. Please sign in again.' });
          supabase.auth.signOut({ scope: 'local' });
        } else {
          setProfileState({ userId, profile: null, error: errorMessage(err) });
        }
      });
    return () => { cancelled = true; };
  }, [userId]);

  // Only trust a profile loaded for the person signed in now.
  const profile = profileState.userId === userId ? profileState.profile : null;
  const authError = profileState.userId === userId ? profileState.error : '';

  const user = useMemo(() => {
    if (!session) return null;
    const meta = session.user.user_metadata || {};
    return {
      id: session.user.id,
      email: session.user.email,
      name: profile?.displayName || meta.full_name || meta.name || session.user.email,
      avatarUrl: profile?.avatarUrl || meta.avatar_url || null,
      lastSlug: profile?.lastSlug || null,
      isAdmin: Boolean(profile?.isAdmin),
    };
  }, [session, profile]);

  // Signs out this device only, and works offline: Supabase clears the local
  // session first, then revokes it on its server.
  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const value = useMemo(() => ({
    user,
    authLoading,
    authError,
    canSignIn: supabaseConfigured,
    signIn: signInWithGoogle,
    signOut,
  }), [user, authLoading, authError, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
};
