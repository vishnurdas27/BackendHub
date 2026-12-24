import { useLocation } from 'react-router-dom';

// The login page's address, remembering the current page so sign-in can
// return to it.
export function useSignInPath() {
  const { pathname, search, hash } = useLocation();
  if (pathname === '/login') return `/login${search}`;
  return `/login?next=${encodeURIComponent(pathname + search + hash)}`;
}
