import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import api, { errorMessage } from '../api/axios';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { localDay } from '../utils/helpers';

const ProgressContext = createContext(null);

const EMPTY = { topics: {}, lastSlug: null, activity: {}, streak: 0 };

// The signed-in person's progress: topics studied, review deck, quiz bests,
// streak. Changes show at once and are saved to the API; if saving fails the
// change is undone and a message says so. Signed-out visitors have none.
export function ProgressProvider({ children }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const userId = user?.id ?? null;
  const [state, setState] = useState({ userId: null, progress: null, error: '' });

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    api.get('/progress', { params: { today: localDay() } })
      .then(({ data }) => { if (!cancelled) setState({ userId, progress: data, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ userId, progress: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [userId]);

  const current = state.userId === userId ? state : { progress: null, error: '' };
  const progress = userId ? current.progress : null;

  const patchTopic = useCallback((slug, change) => {
    setState((s) => {
      if (!s.progress) return s;
      const before = s.progress.topics[slug] || { studied: false, inDeck: false, quizBest: null, quizTotal: null };
      return { ...s, progress: { ...s.progress, topics: { ...s.progress.topics, [slug]: { ...before, ...change } } } };
    });
  }, []);

  // changes: { studied?, inDeck?, quizScore?, quizTotal? }
  const updateTopic = useCallback(async (slug, changes) => {
    if (!userId) return null;
    const previous = state.progress?.topics[slug];
    const optimistic = {};
    if (changes.studied !== undefined) optimistic.studied = changes.studied;
    if (changes.inDeck !== undefined) optimistic.inDeck = changes.inDeck;
    patchTopic(slug, optimistic);
    try {
      const { data } = await api.put(`/progress/topics/${slug}`, { ...changes, today: localDay() });
      patchTopic(slug, data);
      setState((s) => {
        if (!s.progress) return s;
        const today = localDay();
        const activity = { ...s.progress.activity, [today]: (s.progress.activity[today] || 0) + 1 };
        const streak = s.progress.activity[today] ? s.progress.streak : s.progress.streak + 1;
        return { ...s, progress: { ...s.progress, activity, streak } };
      });
      return data;
    } catch (err) {
      patchTopic(slug, previous || { studied: false, inDeck: false });
      showToast(`Couldn't save: ${errorMessage(err)}`);
      return null;
    }
  }, [userId, state.progress, patchTopic, showToast]);

  const setLastTopic = useCallback((slug) => {
    if (!userId) return;
    setState((s) => (s.progress ? { ...s, progress: { ...s.progress, lastSlug: slug } } : s));
    api.put('/progress/last', { slug }).catch(() => { /* only a convenience; ignore */ });
  }, [userId]);

  const value = useMemo(() => {
    const p = progress || EMPTY;
    const studiedSlugs = Object.keys(p.topics).filter((slug) => p.topics[slug].studied);
    return {
      progress: p,
      loaded: Boolean(progress),
      error: current.error,
      studiedCount: studiedSlugs.length,
      isStudied: (slug) => Boolean(p.topics[slug]?.studied),
      topicState: (slug) => p.topics[slug] || null,
      updateTopic,
      setLastTopic,
    };
  }, [progress, current.error, updateTopic, setLastTopic]);

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useProgress = () => {
  const ctx = useContext(ProgressContext);
  if (!ctx) throw new Error('useProgress must be inside ProgressProvider');
  return ctx;
};
