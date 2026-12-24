import { useCallback, useEffect, useSyncExternalStore } from 'react';
import api, { errorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { localDay } from './helpers';

// The signed-in person's section test scores and ticked project steps, shared
// by the practice pages and the dashboard. Loaded once, on the first page
// that needs it; changes show at once and are saved to the API.
let store = { userId: null, status: 'idle', tests: {}, steps: [], error: '' };
const listeners = new Set();

function set(next) {
  store = { ...store, ...next };
  listeners.forEach((l) => l());
}
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => store;

function load(userId) {
  if (store.userId === userId && store.status !== 'idle') return;
  set({ userId, status: 'loading', tests: {}, steps: [], error: '' });
  api.get('/practice')
    .then(({ data }) => { if (store.userId === userId) set({ status: 'ready', tests: data.tests, steps: data.steps }); })
    .catch((err) => { if (store.userId === userId) set({ status: 'error', error: errorMessage(err) }); });
}

const withStep = (steps, id, done) => (done ? [...new Set([...steps, id])] : steps.filter((s) => s !== id));

// { tests, steps, loaded, canSave, saveTest(id, score), setStep(id, done) }
export function usePractice() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const userId = user?.id ?? null;
  const current = useSyncExternalStore(subscribe, snapshot);

  useEffect(() => {
    if (userId) load(userId);
  }, [userId]);

  const saveTest = useCallback(async (id, score) => {
    if (!userId || store.userId !== userId) return null;
    try {
      const { data } = await api.post(`/practice/tests/${id}`, { score, today: localDay() });
      if (store.userId === userId) set({ tests: { ...store.tests, [id]: data } });
      return data;
    } catch (err) {
      showToast(`Couldn't save your score: ${errorMessage(err)}`);
      return null;
    }
  }, [userId, showToast]);

  const setStep = useCallback(async (id, done) => {
    if (!userId || store.userId !== userId) return;
    set({ steps: withStep(store.steps, id, done) });
    try {
      await api.put(`/practice/steps/${id}`, { done, today: localDay() });
    } catch (err) {
      if (store.userId === userId) set({ steps: withStep(store.steps, id, !done) });
      showToast(`Couldn't save: ${errorMessage(err)}`);
    }
  }, [userId, showToast]);

  const mine = userId && current.userId === userId;
  return {
    tests: mine ? current.tests : {},
    steps: mine ? current.steps : [],
    loaded: Boolean(mine && current.status === 'ready'),
    canSave: Boolean(userId),
    saveTest,
    setStep,
  };
}

// Content that never changes while the site is open, fetched once per path.
const cache = new Map();
export function fetchOnce(path) {
  if (!cache.has(path)) {
    const p = api.get(path).then(({ data }) => data);
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path);
}
