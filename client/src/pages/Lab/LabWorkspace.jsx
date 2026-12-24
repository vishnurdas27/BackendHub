import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CodeMirror from 'codemirror';
import 'codemirror/mode/javascript/javascript';
import 'codemirror/mode/sql/sql';
import 'codemirror/addon/edit/closebrackets';
import 'codemirror/addon/edit/matchbrackets';
import 'codemirror/addon/comment/comment';
import { errorMessage } from '../../api/axios';
import { useToast } from '../../context/ToastContext';
import { mountLab } from '../../lab/labCore';
import { createLabHub } from '../../lab/labHub';
import { useLab } from '../../utils/lab';
import { fetchOnce } from '../../utils/practice';
import '../../lab/lab.css';
import './Lab.css';
import './LabDark.css';

// The lab engine looks for CodeMirror 5 on window, as it did on the old site.
window.CodeMirror = CodeMirror;

// One exercise, or the sandbox: the original lab's workspace (editor, request
// panel, console, database view, tests), run by labCore.js. This page loads
// on its own, so the editor and PostgreSQL only download for the lab.
export default function LabWorkspace({ id }) {
  const [page, setPage] = useState({ id: null, data: null, error: '', missing: false });
  const lab = useLab();
  const holder = useRef(null);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const go = useEffectEvent((path) => navigate(path));
  const warn = useEffectEvent((message) => showToast(message));

  useEffect(() => {
    let cancelled = false;
    fetchOnce(`/content/lab/${id}`)
      .then((data) => { if (!cancelled) setPage({ id, data, error: '', missing: false }); })
      .catch((err) => { if (!cancelled) setPage({ id, data: null, error: errorMessage(err), missing: err.response?.status === 404 }); });
    return () => { cancelled = true; };
  }, [id]);

  const data = page.id === id ? page.data : null;
  const ready = Boolean(data && lab.loaded);

  useEffect(() => {
    if (data) document.title = `${id === 'sandbox' ? 'Sandbox' : data.title} · API Lab · Backend Hub`;
  }, [id, data]);

  // The engine wires itself into this markup, so each start gets a fresh copy.
  useEffect(() => {
    const el = holder.current;
    if (!ready || !el) return undefined;
    el.innerHTML = data.html;
    const hub = createLabHub({ exerciseId: id === 'sandbox' ? null : id, navigate: go, onError: warn });
    const stop = mountLab(el.querySelector('[data-lab]'), hub);
    const onHide = () => hub.flush();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      stop();
      hub.flush();
    };
  }, [ready, id, data]);

  // Links in the workspace: ours open in the app, others in a new tab.
  const onClick = (e) => {
    const link = e.target.closest('a[href]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = link.getAttribute('href');
    if (href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      navigate(href);
    } else if (/^https?:/.test(href)) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  };

  if (page.id === id && !data) {
    return (
      <div className="page-state wrap">
        <h1>{page.missing ? 'No such exercise' : 'Couldn’t load the lab'}</h1>
        <p>{page.missing ? 'This exercise isn’t in the API Lab.' : page.error}</p>
        <Link className="btn ghost" to="/lab">All exercises</Link>
      </div>
    );
  }
  if (lab.error) {
    return (
      <div className="page-state wrap">
        <h1>Couldn’t load your lab work</h1>
        <p>{lab.error}</p>
      </div>
    );
  }

  return (
    <div className="labx lab-host">
      {lab.loaded && !lab.signedIn && (
        <p className="lab-local wrap">Your code and test results are kept in this browser. <Link to="/login">Sign in</Link> to keep them in your account.</p>
      )}
      {!ready && (
        <div className="lab-page wrap" aria-busy="true">
          <div className="skeleton" style={{ height: 34, width: '40%', marginBottom: 14 }} />
          <div className="skeleton" style={{ height: 'calc(100dvh - var(--topbar-h) - 120px)', minHeight: 420 }} />
        </div>
      )}
      <div ref={holder} onClick={onClick} hidden={!ready} />
    </div>
  );
}
