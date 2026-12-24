import { useCallback, useEffect, useSyncExternalStore } from 'react';
import api, { errorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { localDay } from './helpers';

// The signed-in person's interview practice, shared by every page that shows
// questions: id -> { answer, confident }. Loaded once, on the first page that
// needs it; changes show at once and are saved to the API.
let store = { userId: null, status: 'idle', answers: {}, error: '' };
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
  set({ userId, status: 'loading', answers: {}, error: '' });
  api.get('/interview')
    .then(({ data }) => {
      if (store.userId !== userId) return;
      set({ status: 'ready', answers: Object.fromEntries(data.answers.map(({ id, answer, confident }) => [id, { answer, confident }])) });
    })
    .catch((err) => { if (store.userId === userId) set({ status: 'error', error: errorMessage(err) }); });
}

function patch(id, value) {
  const answers = { ...store.answers };
  if (!value || (!value.answer && !value.confident)) delete answers[id];
  else answers[id] = value;
  set({ answers });
}

// { answers, loaded, error, canSave, save(id, { answer?, confident? }) }.
// Signed out: nothing is saved and canSave is false.
export function useInterview() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const userId = user?.id ?? null;
  const current = useSyncExternalStore(subscribe, snapshot);

  useEffect(() => {
    if (userId) load(userId);
  }, [userId]);

  const save = useCallback(async (id, changes) => {
    if (!userId || store.userId !== userId) return;
    const before = store.answers[id];
    patch(id, { answer: '', confident: false, ...before, ...changes });
    try {
      const { data } = await api.put(`/interview/${id}`, { ...changes, today: localDay() });
      if (store.userId === userId) patch(id, { answer: data.answer, confident: data.confident });
    } catch (err) {
      if (store.userId === userId) patch(id, before);
      showToast(`Couldn't save: ${errorMessage(err)}`);
    }
  }, [userId, showToast]);

  const mine = userId && current.userId === userId;
  return {
    answers: mine ? current.answers : {},
    loaded: Boolean(mine && current.status === 'ready'),
    error: mine ? current.error : '',
    canSave: Boolean(userId),
    save,
  };
}
