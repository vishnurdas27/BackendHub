import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { getInitials, percent, themedColor } from '../../utils/helpers';
import Search from '../Search/Search';
import { useSignInPath } from '../../utils/useSignInPath';
import { useReviewDue } from '../../utils/review';
import { useUsagePing } from '../../utils/useUsagePing';
import { setTheme, useTheme } from '../../utils/theme';
import { useServerWaking } from '../../api/axios';
import SignInPrompt from '../SignInPrompt/SignInPrompt';
import './AppLayout.css';

// The places to go. The phone tab bar adds Home; the brand does that job in
// the top bar. Review shows how many cards are waiting today.
const NAV = [
  { to: '/topics', label: 'Topics', icon: <path d="M5 5h14M5 12h14M5 19h9" /> },
  { to: '/lessons', label: 'Lessons', icon: <><rect x="4" y="5" width="16" height="12" rx="2" /><path d="m10 9 4 2-4 2z" /><path d="M8 20h8" /></> },
  { to: '/review', label: 'Review', due: true, icon: <><rect x="4" y="7" width="13" height="13" rx="2" /><path d="M8 4h10a2 2 0 0 1 2 2v10" /></> },
  { to: '/practice', label: 'Practice', also: ['/interview', '/tests', '/projects', '/lab', '/labs', '/code', '/glossary'], icon: <><path d="m8.5 12 2.5 2.5 5-5" /><circle cx="12" cy="12" r="8.5" /></> },
  { to: '/roadmap', label: 'Roadmap', icon: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" /></> },
];

function DueBadge() {
  const due = useReviewDue();
  if (!due) return null;
  return <span className="due-badge" aria-label={`${due} cards due`}>{due > 99 ? '99+' : due}</span>;
}

// While reading a topic or a lesson, a line under the top bar fills in the
// colour of the topic's section.
function ReadingLine() {
  const { pathname } = useLocation();
  const { topicsBySlug, lessonsByHref, sectionsById } = useContent();
  const bar = useRef(null);
  const [, kind, name] = pathname.split('/');
  const sectionId = kind === 'topics' ? topicsBySlug.get(name)?.section
    : kind === 'lessons' ? lessonsByHref.get(`/lessons/${name}`)?.section : null;
  const colour = themedColor(sectionsById.get(sectionId)?.color);

  useEffect(() => {
    if (!colour) return undefined;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${room > 0 ? Math.min(1, window.scrollY / room) : 0})`;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [colour, pathname]);

  if (!colour) return null;
  return <div className="readline" ref={bar} style={{ background: colour }} aria-hidden="true" />;
}

function ThemeButton() {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = `Switch to ${next} theme`;
  return (
    <button type="button" className="theme-btn" aria-label={label} title={label} onClick={() => setTheme(next)}>
      {theme === 'dark' ? (
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z" /></svg>
      )}
    </button>
  );
}

function Account() {
  const { user, canSignIn, signOut } = useAuth();
  const signInPath = useSignInPath();
  const { hub } = useContent();
  const { studiedCount } = useProgress();
  const [open, setOpen] = useState(false);
  const [brokenAvatar, setBrokenAvatar] = useState(null);
  const box = useRef(null);
  const location = useLocation();

  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!user) return canSignIn ? <Link className="signin-btn" to={signInPath}>Sign in</Link> : null;

  const total = hub?.topics.length || 0;
  const pct = percent(studiedCount, total);
  return (
    <div className="account" ref={box}>
      <button type="button" className="avatar-btn" aria-expanded={open} aria-label="Your account" onClick={() => setOpen((o) => !o)}>
        {user.avatarUrl && brokenAvatar !== user.avatarUrl
          ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBrokenAvatar(user.avatarUrl)} />
          : <span>{getInitials(user.name)}</span>}
      </button>
      {open && (
        <div className="account-pop">
          <b>{user.name}</b>
          <span className="ap-mail">{user.email}</span>
          <div className="ap-prog">
            <span><b>{studiedCount}</b> of {total} topics studied</span>
            <div className="ap-bar"><i style={{ width: `${pct}%` }} /></div>
          </div>
          <div className="ap-acts">
            <Link className="btn-s solid" to="/dashboard">Your dashboard</Link>
            {user.isAdmin && <Link className="btn-s" to="/admin">Site usage</Link>}
            <button type="button" className="btn-s" onClick={signOut}>Sign out</button>
          </div>
          <Link className="ap-priv" to="/privacy#delete">Your data and deleting your account</Link>
        </div>
      )}
    </div>
  );
}

export default function AppLayout() {
  const location = useLocation();
  const { authError, user } = useAuth();
  const waking = useServerWaking();
  useUsagePing(user?.id);
  // Practice also lights up on the pages it leads to.
  const navClass = (n) => ({ isActive }) => (
    isActive || n.also?.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`)) ? 'active' : undefined
  );

  // A new page starts at the top, or at the #section in its address. (Topic
  // and lesson pages go to the #section themselves once their content has
  // loaded, and links inside them scroll the page on their own.)
  useEffect(() => {
    if (/^\/(topics|lessons)\/./.test(location.pathname)) return;
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <div className="al-shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-in wrap">
          <Link className="brand" to="/" aria-label="Backend Hub home">
            <span className="mark">BE</span><span className="txt">Backend Hub</span>
          </Link>
          <nav className="tnav" aria-label="Main">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} className={navClass(n)}>{n.label}{n.due && <DueBadge />}</NavLink>)}
          </nav>
          <Search />
          <ThemeButton />
          <Account />
        </div>
        <ReadingLine />
        {authError && <div className="auth-error wrap" role="alert">{authError}</div>}
      </header>

      <div id="main" className="al-main"><Outlet /></div>
      <footer className="site-foot">
        <div className="wrap">
          <span>Backend Hub: learn backend engineering one topic at a time.</span>
          <nav aria-label="About this site">
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/terms">Terms of use</Link>
          </nav>
        </div>
      </footer>
      <SignInPrompt />
      {waking && (
        <div className="wake-note" role="status">
          <span className="wake-dot" aria-hidden="true" />
          Starting the server. After a quiet spell this can take up to a minute.
        </div>
      )}

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" /></svg><span>Home</span>
        </NavLink>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={navClass(n)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{n.icon}</svg><span>{n.label}</span>{n.due && <DueBadge />}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
