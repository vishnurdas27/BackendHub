import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useContent } from '../../context/ContentContext';
import { createKit } from '../../lessons/kit';
import { LESSON_SCRIPTS } from '../../lessons/registry';
import { sectionStyle } from '../../utils/helpers';
import { isBuilt } from '../../utils/routes';
import NotFound from '../NotFound/NotFound';
import '../../components/VizPlayer/VizPlayer.css';
import '../../lessons/lessons.css';
import '../../lessons/labkit.css';
import './Lesson.css';

// Lesson markup is fetched once per visit; the script and its styles load in
// parallel (see LESSON_SCRIPTS), so the simulators start as soon as both are in.
const cache = new Map();

function useLesson(name) {
  const known = Boolean(LESSON_SCRIPTS[name]);
  const [state, setState] = useState({ name, lesson: null, error: '' });

  useEffect(() => {
    if (!known || cache.has(name)) return undefined;
    let cancelled = false;
    LESSON_SCRIPTS[name]().catch(() => {}); // start downloading the script now
    api.get(`/content/lessons/${name}`)
      .then(({ data }) => {
        cache.set(name, data);
        if (!cancelled) setState({ name, lesson: data, error: '' });
      })
      .catch((err) => {
        if (cancelled) return;
        const message = err.response?.status === 404 ? 'notfound' : errorMessage(err, "Couldn't load this lesson.");
        setState({ name, lesson: null, error: message });
      });
    return () => { cancelled = true; };
  }, [name, known]);

  if (!known) return { lesson: null, error: 'notfound' };
  if (cache.has(name)) return { lesson: cache.get(name), error: '' };
  return state.name === name ? state : { lesson: null, error: '' };
}

// The lesson's own markup, brought to life by its script. Each time it mounts,
// the markup is put back as it came from the server and the script runs on it
// from scratch, so leaving and coming back (or React's double mount in
// development) never doubles anything up. Leaving stops its timers and loops.
// It is keyed by lesson name, so another lesson gets a fresh one.
function LessonBody({ name, html, className }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const firstHash = useRef(hash);
  const [status, setStatus] = useState('loading'); // loading | ready | failed

  useLayoutEffect(() => {
    const el = ref.current;
    el.innerHTML = html;
    el.querySelectorAll('a[href^="http"]').forEach((a) => {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });
    let kit = null;
    let cancelled = false;
    LESSON_SCRIPTS[name]()
      .then((mod) => {
        if (cancelled) return;
        kit = createKit(el);
        mod.default(el, kit);
        setStatus('ready');
        // Opened at a #section: go there now that the lesson is built.
        const id = firstHash.current && decodeURIComponent(firstHash.current.slice(1));
        const target = id && document.getElementById(id);
        if (target) target.scrollIntoView();
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(`Lesson "${name}" failed to start:`, err);
        setStatus('failed');
      });
    return () => {
      cancelled = true;
      if (kit) kit.destroy();
    };
  }, [name, html]);

  // Links to other pages of the hub stay inside the app.
  const onClick = (e) => {
    const link = e.target.closest('a[href]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = link.getAttribute('href');
    if (href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      navigate(href);
    }
  };

  return (
    <>
      {status === 'failed' && (
        <p className="lesson-failed" role="alert">
          The demos on this page didn't start. Reload the page to try again; the text below still reads fine.
        </p>
      )}
      {/* Hidden for the moment until the script has built the demos, so
          half-made widgets never flash. React leaves its contents alone. */}
      <div ref={ref} className={`lesson-body${className ? ` ${className}` : ''}${status === 'loading' ? ' is-pending' : ''}`} onClick={onClick} />
    </>
  );
}

export default function Lesson() {
  const { name } = useParams();
  const { hash } = useLocation();
  const { lesson, error } = useLesson(name);
  const { topicsBySlug, sectionsById } = useContent();

  // A new lesson starts at the top. (With a #section in the address, the
  // lesson body goes there once its script has built the page.)
  useEffect(() => {
    if (lesson && !hash) window.scrollTo(0, 0);
    // Only when the lesson changes, not on every in-page #link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson]);

  useEffect(() => {
    if (lesson) document.title = `${lesson.title} · Backend Hub`;
    return () => { document.title = 'Backend Hub'; };
  }, [lesson]);

  if (error === 'notfound') return <NotFound />;
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't open this lesson</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button>
      </main>
    );
  }
  if (!lesson) {
    return (
      <main className="lesson-loading wrap" aria-busy="true">
        <div className="skeleton" style={{ height: 28, width: '40%' }} />
        <div className="skeleton" style={{ height: 56, width: '70%' }} />
        <div className="skeleton" style={{ height: 320 }} />
      </main>
    );
  }

  const topic = topicsBySlug.get(lesson.topic);
  const section = sectionsById.get(lesson.section);
  // Where this lesson sits, and the way to its topic's notes.
  const bar = (
    <>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link to="/lessons">Lessons</Link><span>/</span>
        {section && <Link to={`/lessons#ls-${section.id}`} className="sec-pill">{section.name}</Link>}
      </nav>
      <Link className="lsn-notes" to={`/topics/${lesson.topic}`}>Read the {topic?.title || 'topic'} notes</Link>
    </>
  );

  if (lesson.kind === 'notebook') {
    return (
      <div className="lesson-nb" style={sectionStyle(section)}>
        <div className="lsn-bar wrap">{bar}</div>
        <LessonBody key={name} name={name} html={lesson.html} className={`lsx-${name}`} />
      </div>
    );
  }

  const endLinks = lesson.endLinks.filter((l) => isBuilt(l.href));
  return (
    <main className="lsn-page wrap" style={sectionStyle(section)}>
      <div className="lsn-bar">{bar}</div>
      <header className="lsn-hero">
        <p className="eyebrow">{lesson.eyebrow}</p>
        <h1>{lesson.title}</h1>
        <p>{lesson.desc}</p>
        <ol className="lsn-toc" aria-label="Lesson contents">
          {lesson.toc.map((t) => (
            <li key={t.id}><a href={`#${t.id}`}><i>{t.n}</i>{t.title}</a></li>
          ))}
        </ol>
      </header>
      <LessonBody key={name} name={name} html={lesson.html} />
      <div className="lsn-end">
        {endLinks.map((l, i) => (
          <Link key={l.href} className={`btn-s${i === 0 ? ' pri' : ''}`} to={l.href}>{l.label}</Link>
        ))}
      </div>
    </main>
  );
}
