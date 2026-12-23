import axios from 'axios';
import { getAccessToken } from '../lib/supabase';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
});

// Every request carries the Supabase access token when someone is signed in.
// Supabase refreshes it in the background, so read it fresh each time.
api.interceptors.request.use(async (config) => {
  const token = await getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// One readable message for any failed request.
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED' || err?.message === 'Network Error') {
    return "Can't reach the Backend Hub server. Check that it is running.";
  }
  return fallback;
}

export default api;
