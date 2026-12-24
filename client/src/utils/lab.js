import { useEffect, useSyncExternalStore } from 'react';
import api, { errorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { localDay } from './helpers';

// The API Lab's saved state: test results per exercise ({ id: { best, total,
// passed } }) and the code written in it (saves, keyed as in the server's
// migration 006: 'ex:<id>', 'ex:<id>~bak', 'proj:<id>', 'cur').
// Signed in, it lives in the account; signed out, in this browser, so the
// lab works without an account.
const LOCAL_KEY = 'bh-lab';
const LOCAL = 'local';

let store = { owner: null, status: 'idle', results: {}, saves: {}, error: '' };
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

function readLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY));
    return { results: saved?.results || {}, saves: saved?.saves || {} };
  } catch {
    return { results: {}, saves: {} };
  }
}
function writeLocal() {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ results: store.results, saves: store.saves }));
  } catch { /* storage full or blocked: the lab still works, unsaved */ }
}

function load(owner) {
  if (store.owner === owner && store.status !== 'idle') return;
  if (owner === LOCAL) {
    set({ owner, status: 'ready', ...readLocal(), error: '' });
    return;
  }
  set({ owner, status: 'loading', results: {}, saves: {}, error: '' });
  api.get('/lab')
    .then(({ data }) => { if (store.owner === owner) set({ status: 'ready', results: data.results, saves: data.saves }); })
    .catch((err) => { if (store.owner === owner) set({ status: 'error', error: errorMessage(err) }); });
}

// A test run's result. The best count is kept, here and on the server.
export function saveLabResult(id, passing, total, onError) {
  const owner = store.owner;
  const was = store.results[id];
  const best = Math.max(was?.best ?? 0, passing);
  set({ results: { ...store.results, [id]: { ...was, best, total, passed: Boolean(was?.passed) || best === total } } });
  if (owner === LOCAL) return writeLocal();
  return api.post(`/lab/results/${id}`, { passing, today: localDay() })
    .then(({ data }) => { if (store.owner === owner) set({ results: { ...store.results, [id]: data } }); })
    .catch((err) => onError?.(`Couldn't save your test result: ${errorMessage(err)}`));
}

// Saves (or, with value undefined, removes) one piece of lab code.
export function saveLabCode(key, value, onError) {
  const owner = store.owner;
  const saves = { ...store.saves };
  if (value === undefined) delete saves[key]; else saves[key] = value;
  set({ saves });
  if (owner === LOCAL) return writeLocal();
  const req = value === undefined ? api.delete(`/lab/saves/${key}`) : api.put(`/lab/saves/${key}`, { value });
  return req.catch((err) => onError?.(`Couldn't save your code: ${errorMessage(err)}`));
}

export const labState = () => store;

// { results, saves, loaded, error, signedIn }
export function useLab() {
  const { user, authLoading } = useAuth();
  const owner = authLoading ? null : (user?.id ?? LOCAL);
  const current = useSyncExternalStore(subscribe, snapshot);

  useEffect(() => {
    if (owner) load(owner);
  }, [owner]);

  const mine = owner && current.owner === owner;
  return {
    results: mine ? current.results : {},
    saves: mine ? current.saves : {},
    loaded: Boolean(mine && current.status === 'ready'),
    error: mine && current.status === 'error' ? current.error : '',
    signedIn: Boolean(user),
  };
}
