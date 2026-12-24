import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { getInitials, percent } from '../../utils/helpers';
import Search from '../Search/Search';
import SiteMenu from '../SiteMenu/SiteMenu';
import { useSignInPath } from '../../utils/useSignInPath';
import './AppLayout.css';

const isTyping = (el) => /input|textarea|select/i.test(el?.tagName || '') || el?.isContentEditable;

export default function AppLayout() {
  const location = useLocation();
  const { user, canSignIn, signOut, authError } = useAuth();
  const signInPath = useSignInPath();
  const { hub } = useContent();
  const { studiedCount } = useProgress();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [brokenAvatar, setBrokenAvatar] = useState(null);
  const accountRef = useRef(null);

  const total = hub?.topics.length || 0;
  const pct = percent(studiedCount, total);

  // Close panels when the page changes. (Comparing during render avoids an
  // extra effect pass.)
  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    setMenuOpen(false);
    setAccountOpen(false);
  }

  // M opens and closes the menu, Esc closes it (as on the original site).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { setMenuOpen(false); setAccountOpen(false); return; }
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(document.activeElement)) {
        e.preventDefault();
        setMenuOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // A new page starts at the top, or at the #section in its address. (Topic
  // and lesson pages go to the #section themselves once their content has
  // loaded, and links inside them scroll the page on their own.)
  useEffect(() => {
    if (/^\/(topics|lessons)\//.test(location.pathname)) return;
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    document.body.classList.toggle('gm-open', menuOpen);
    return () => document.body.classList.remove('gm-open');
  }, [menuOpen]);

  useEffect(() => {
    if (!accountOpen) return undefined;
    const onDown = (e) => { if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [accountOpen]);

  return (
    <div className="al-shell">
      <header className="topbar">
        <div className="topbar-in wrap">
          <Link className="brand" to="/" aria-label="Backend Hub home">
            <span className="mark">BE</span><span className="txt">Backend Hub</span>
          </Link>
          <button type="button" className="gm-btn" aria-expanded={menuOpen} aria-controls="gm" onClick={() => setMenuOpen((o) => !o)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>Menu</span>
          </button>
          <nav className="tnav" aria-label="Study tools">
            <NavLink to="/review" className="keep">Review</NavLink>
            <NavLink to="/lab" className="keep">API Lab</NavLink>
          </nav>
          <Search />
          {user && (
            <div className="prog-chip" title={`${studiedCount} of ${total} topics studied`}>
              <span className="mini"><i style={{ width: `${pct}%` }} /></span>
              <span>{pct}%</span>
            </div>
          )}
          <div className="account" ref={accountRef}>
            {user ? (
              <>
                <button type="button" className="avatar-btn" aria-expanded={accountOpen} aria-label="Your account" onClick={() => setAccountOpen((o) => !o)}>
                  {user.avatarUrl && brokenAvatar !== user.avatarUrl
                    ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBrokenAvatar(user.avatarUrl)} />
                    : <span>{getInitials(user.name)}</span>}
                </button>
                {accountOpen && (
                  <div className="account-pop" role="menu">
                    <b>{user.name}</b>
                    <span>{user.email}</span>
                    <p>Progress is saved to your account, on every device.</p>
                    <button type="button" className="btn-s" role="menuitem" onClick={signOut}>Sign out</button>
                  </div>
                )}
              </>
            ) : canSignIn ? (
              <Link className="btn-s solid signin-btn" to={signInPath}>Sign in</Link>
            ) : null}
          </div>
        </div>
        {authError && <div className="auth-error wrap" role="alert">{authError}</div>}
      </header>

      {menuOpen && <SiteMenu onClose={() => setMenuOpen(false)} />}

      <Outlet />

      <nav className="bbar" aria-label="Quick navigation">
        <NavLink to="/" end>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" /></svg><span>Home</span>
        </NavLink>
        <Link to="/#roadmap">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V5M5 6h11l-2 3 2 3H5" /></svg><span>Roadmap</span>
        </Link>
        <NavLink to="/review">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="13" height="13" rx="2" /><path d="M8 3h11a1 1 0 0 1 1 1v11" /></svg><span>Review</span>
        </NavLink>
        <NavLink to="/lab">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13 6l-2 12" /></svg><span>API Lab</span>
        </NavLink>
        <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>Menu</span>
        </button>
      </nav>
    </div>
  );
}
