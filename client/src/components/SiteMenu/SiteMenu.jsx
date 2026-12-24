import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { sectionStyle } from '../../utils/helpers';
import './SiteMenu.css';

const TOOLS = [
  ['/review', 'Flashcard review'],
  ['/interview', 'Interview prep'],
  ['/tests/01', 'Section tests'],
  ['/lab', 'API Lab'],
  ['/lab/sandbox', 'Lab sandbox'],
  ['/projects', 'Practice projects'],
  ['/labs', 'Hands-on labs'],
  ['/code', 'Code examples'],
  ['/glossary', 'Glossary'],
];

// The full-site menu ("Where to?"): quick links, tools, lessons, all topics.
export default function SiteMenu({ onClose }) {
  const { hub, topicsBySlug, topicsBySection } = useContent();
  const { user } = useAuth();
  const { isStudied, progress } = useProgress();
  const location = useLocation();
  const firstLink = useRef(null);

  useEffect(() => { firstLink.current?.focus(); }, []);

  if (!hub) return null;

  const currentSlug = location.pathname.startsWith('/topics/') ? location.pathname.split('/')[2] : null;
  const current = currentSlug ? topicsBySlug.get(currentSlug) : null;
  const lastSlug = progress.lastSlug || user?.lastSlug;
  const last = lastSlug ? topicsBySlug.get(lastSlug) : null;

  let reading;
  if (current) {
    const index = hub.topics.indexOf(current);
    const next = hub.topics.slice(index + 1).find((t) => !isStudied(t.slug));
    if (next) reading = [`/topics/${next.slug}`, 'Next topic', next.title];
  }
  if (!reading) {
    reading = last
      ? [`/topics/${last.slug}`, 'Continue reading', last.title]
      : [`/topics/${hub.topics[0].slug}`, 'Start reading', hub.topics[0].title];
  }

  const quick = [
    ['/#roadmap', 'Roadmap', `${hub.roadmap.length} phases to interview-ready`],
    reading,
    ['/review', 'Review', 'Spaced-repetition flashcards'],
    ['/lab', 'API Lab', `${hub.lab.exercises.length} Express + PostgreSQL exercises`],
    ['/dashboard', 'Dashboard', 'Progress and weak spots'],
  ];

  return (
    <div className="gm" id="gm">
      <div className="gm-back" onClick={onClose} />
      <div className="gm-card wrap" role="dialog" aria-modal="true" aria-label="Site menu">
        <div className="gm-head">
          <b>Where to?</b>
          <span className="gm-k">Press <kbd>M</kbd> to open, <kbd>Esc</kbd> to close</span>
          <button type="button" className="btn-s" onClick={onClose}>Close</button>
        </div>
        <div className="gm-quick">
          {quick.map(([to, title, sub], i) => (
            <Link key={title} to={to} ref={i === 0 ? firstLink : undefined} onClick={onClose}>
              <b>{title}</b><span>{sub}</span>
            </Link>
          ))}
        </div>
        <div className="gm-cols">
          <div>
            <h3>Practice</h3>
            <div className="gm-links">
              {TOOLS.map(([to, label]) => <Link key={to} to={to} onClick={onClose}>{label}</Link>)}
            </div>
          </div>
          <div>
            <h3>Interactive lessons</h3>
            <div className="gm-links">
              {hub.lessons.map((l) => <Link key={l.href} to={l.href} onClick={onClose}>{l.title}</Link>)}
              <Link to="/lessons" onClick={onClose}><b>All {hub.allLessons.length} lessons →</b></Link>
            </div>
          </div>
        </div>
        <h3>All topics</h3>
        <div className="gm-secs">
          {hub.sections.map((s) => {
            const topics = topicsBySection.get(s.id) || [];
            const done = topics.filter((t) => isStudied(t.slug)).length;
            return (
              <details key={s.id} className="gm-sec" style={sectionStyle(s)} open={!current || current.section === s.id}>
                <summary>
                  <span className="num">{s.id}</span><span className="nm">{s.name}</span>
                  {user && <small>{done}/{topics.length}</small>}
                </summary>
                <ul>
                  {topics.map((t) => (
                    <li key={t.slug}>
                      <Link to={`/topics/${t.slug}`} aria-current={t.slug === currentSlug ? 'page' : undefined} onClick={onClose}>
                        <i className={isStudied(t.slug) ? 'on' : ''} />{t.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      </div>
    </div>
  );
}
