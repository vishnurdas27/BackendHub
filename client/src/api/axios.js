import { useSyncExternalStore } from 'react';
import axios from 'axios';
import { getAccessToken } from '../lib/supabase';

// The timeout is long because, on Render's free plan, the API sleeps after
// 15 quiet minutes and the request that wakes it can take up to a minute.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 90000,
});

// How many requests have been waiting longer than a few seconds: while any
// have, the layout says the server is starting, so the page doesn't just
// look stuck.
const SLOW_MS = 4000;
let slow = 0;
const slowListeners = new Set();
function setSlow(n) {
  slow = n;
  slowListeners.forEach((listener) => listener());
}
function startWatch(config) {
  config.slowTimer = setTimeout(() => {
    config.wasSlow = true;
    setSlow(slow + 1);
  }, SLOW_MS);
}
function endWatch(config) {
  if (!config) return;
  clearTimeout(config.slowTimer);
  if (config.wasSlow) {
    config.wasSlow = false;
    setSlow(slow - 1);
  }
}

export function useServerWaking() {
  return useSyncExternalStore((listener) => {
    slowListeners.add(listener);
    return () => slowListeners.delete(listener);
  }, () => slow > 0);
}

// Every request carries the Supabase access token when someone is signed in.
// Supabase refreshes it in the background, so read it fresh each time.
api.interceptors.request.use(async (config) => {
  const token = await getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  startWatch(config);
  return config;
});

api.interceptors.response.use(
  (response) => { endWatch(response.config); return response; },
  (err) => { endWatch(err.config); return Promise.reject(err); },
);

// One readable message for any failed request.
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED' || err?.message === 'Network Error') {
    return "Can't reach the Backend Hub server. Check your connection and try again.";
  }
  return fallback;
}

export default api;
