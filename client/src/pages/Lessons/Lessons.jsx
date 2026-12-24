import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { sectionStyle } from '../../utils/helpers';
import './Lessons.css';

// Every interactive lesson, grouped by section, with a filter box.
export default function Lessons() {
  const { hub, loading, error, reload, topicsBySlug } = useContent();
  const { isStudied } = useProgress();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(null);
  const bar = useRef(null);

  const groups = useMemo(() => {
    if (!hub) return [];
    const q = query.trim().toLowerCase();
    const match = (l) => !q || [l.title, l.text, topicsBySlug.get(l.topic)?.title || ''].some((s) => s.toLowerCase().includes(q));
    return hub.sections
      .map((s) => ({ section: s, lessons: hub.allLessons.filter((l) => l.section === s.id && match(l)) }))
      .filter((g) => g.lessons.length);
  }, [hub, query, topicsBySlug]);

  // Highlight the section being read, and keep its chip in view in the bar.
  useEffect(() => {
    if (!groups.length) return undefined;
    const io = new IntersectionObserver((entries) => {
      const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (seen[0]) setActive(seen[0].target.id.slice(3));
    }, { rootMargin: '-130px 0px -60% 0px' });
    groups.forEach((g) => { const el = document.getElementById(`ls-${g.section.id}`); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [groups]);

  useEffect(() => {
    const chip = bar.current?.querySelector(`[data-s="${active}"]`);
    if (chip) bar.current.scrollTo({ left: chip.offsetLeft - (bar.current.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [active]);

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

  const featured = new Set(hub.lessons.map((l) => l.href));
  const shown = groups.reduce((n, g) => n + g.lessons.length, 0);

  return (
    <main className="lp wrap">
      <header className="lp-head">
        <div className="eyebrow">Interactive lessons</div>
        <h1>{hub.allLessons.length} lessons, <em>one for every topic.</em></h1>
        <p className="lede">
          Each lesson turns a topic into things you can poke: simulations, step-through animations and
          what-if controls, then a short quiz. They pair with the notes on each topic page.
        </p>
        <label className="lp-search">
          <span className="sr-only">Filter lessons</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter: caching, queue, JWT…" />
          <small aria-live="polite">{query ? `${shown} of ${hub.allLessons.length}` : ''}</small>
        </label>
      </header>

      <nav className="lp-jump" aria-label="Sections" ref={bar}>
        {groups.map(({ section: s, lessons }) => (
          <a key={s.id} href={`#ls-${s.id}`} style={sectionStyle(s)} data-s={s.id} className={active === s.id ? 'on' : undefined} aria-current={active === s.id ? 'true' : undefined}><i />{s.id} {s.name} <small>{lessons.length}</small></a>
        ))}
      </nav>

      {!groups.length && <p className="lp-none">No lesson matches “{query}”.</p>}

      {groups.map(({ section: s, lessons }) => (
        <section key={s.id} id={`ls-${s.id}`} className="lp-sec" style={sectionStyle(s)} aria-labelledby={`ls-h-${s.id}`}>
          <div className="lp-sec-h">
            <span className="no">{s.id}</span>
            <div>
              <h2 id={`ls-h-${s.id}`}>{s.name}</h2>
              <p>{s.blurb}</p>
            </div>
          </div>
          <div className="lp-grid">
            {lessons.map((l, i) => {
              const topic = topicsBySlug.get(l.topic);
              const done = isStudied(l.topic);
              return (
                <Link key={l.href} to={l.href} className="lp-card" style={{ '--i': i }}>
                  <span className="lp-k">
                    {topic?.title}
                    {featured.has(l.href) && <span className="lp-tag">Featured</span>}
                    {done && <span className="lp-tag done">Studied</span>}
                  </span>
                  <b>{l.title}</b>
                  <p>{l.text}</p>
                  <span className="lp-go">Open lesson <span aria-hidden="true">→</span></span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
