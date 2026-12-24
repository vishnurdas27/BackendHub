import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import SectionNav from '../../components/SectionNav/SectionNav';
import { sectionStyle } from '../../utils/helpers';
import './Lessons.css';

// Every interactive lesson, grouped by section, with a filter box.
export default function Lessons() {
  const { hub, loading, error, reload, topicsBySlug } = useContent();
  const { isStudied } = useProgress();
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    if (!hub) return [];
    const q = query.trim().toLowerCase();
    const match = (l) => !q || [l.title, l.text, topicsBySlug.get(l.topic)?.title || ''].some((s) => s.toLowerCase().includes(q));
    return hub.sections
      .map((s) => ({ section: s, lessons: hub.allLessons.filter((l) => l.section === s.id && match(l)) }))
      .filter((g) => g.lessons.length);
  }, [hub, query, topicsBySlug]);
  const navItems = useMemo(() => groups.map((g) => ({ section: g.section, count: g.lessons.length })), [groups]);

  useEffect(() => {
    document.title = 'Interactive lessons · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  if (loading) return <main className="lp wrap"><div className="skeleton" style={{ height: 320 }} /></main>;
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't load the lessons</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={reload}>Try again</button>
      </main>
    );
  }

  const shown = groups.reduce((n, g) => n + g.lessons.length, 0);

  return (
    <main className="lp wrap">
      <header className="lp-head">
        <h1>Interactive lessons</h1>
        <p className="lede">
          One for every topic. Each turns the topic into something you can click: simulations,
          step-through animations and what-if controls, then a short quiz.
        </p>
        <label className="lp-search">
          <span className="visually-hidden">Filter lessons</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter: caching, queue, JWT…" />
          <small aria-live="polite">{query ? `${shown} of ${hub.allLessons.length}` : `${hub.allLessons.length} lessons`}</small>
        </label>
      </header>

      <SectionNav items={navItems} prefix="ls-" label="Lesson sections" />

      {!groups.length && <p className="lp-none">No lesson matches “{query}”. Try a shorter word, or <button type="button" className="lnk-btn" onClick={() => setQuery('')}>clear the filter</button>.</p>}

      {groups.map(({ section: s, lessons }) => (
        <section key={s.id} id={`ls-${s.id}`} className="lp-sec secnav-target" style={sectionStyle(s)} aria-labelledby={`ls-h-${s.id}`}>
          <div className="lp-sec-h">
            <span className="no">{s.id}</span>
            <div>
              <h2 id={`ls-h-${s.id}`}>{s.name}</h2>
              <p>{s.blurb}</p>
            </div>
          </div>
          <div className="lp-grid">
            {lessons.map((l) => {
              const topic = topicsBySlug.get(l.topic);
              return (
                <Link key={l.href} to={l.href} className="lp-card">
                  <span className="lp-k">
                    {topic?.title}
                    {isStudied(l.topic) && <span className="lp-tag">Studied</span>}
                  </span>
                  <b>{l.title}</b>
                  <p>{l.text}</p>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
