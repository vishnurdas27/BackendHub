import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import api, { errorMessage } from '../api/axios';

const ContentContext = createContext(null);

// The hub's shared content (sections, topic list, roadmap, lessons, tools,
// glossary, search entries). Loaded once; each topic page loads its own body.
export function ContentProvider({ children }) {
  const [state, setState] = useState({ hub: null, error: '', attempt: 0 });

  useEffect(() => {
    let cancelled = false;
    api.get('/content/hub')
      .then(({ data }) => { if (!cancelled) setState((s) => ({ ...s, hub: data, error: '' })); })
      .catch((err) => { if (!cancelled) setState((s) => ({ ...s, error: errorMessage(err, 'Could not load the study content.') })); });
    return () => { cancelled = true; };
  }, [state.attempt]);

  const reload = useCallback(() => setState((s) => ({ ...s, error: '', attempt: s.attempt + 1 })), []);

  const value = useMemo(() => {
    const hub = state.hub;
    const sectionsById = new Map((hub?.sections || []).map((s) => [s.id, s]));
    const topicsBySlug = new Map((hub?.topics || []).map((t) => [t.slug, t]));
    const topicsBySection = new Map((hub?.sections || []).map((s) => [s.id, hub.topics.filter((t) => t.section === s.id)]));
    const lessonsByHref = new Map((hub?.allLessons || []).map((l) => [l.href, l]));
    return { hub, error: state.error, loading: !hub && !state.error, reload, sectionsById, topicsBySlug, topicsBySection, lessonsByHref };
  }, [state.hub, state.error, reload]);

  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useContent = () => {
  const ctx = useContext(ContentContext);
  if (!ctx) throw new Error('useContent must be inside ContentProvider');
  return ctx;
};
