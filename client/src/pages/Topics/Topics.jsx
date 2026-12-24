import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import SectionNav from '../../components/SectionNav/SectionNav';
import { percent, sectionStyle } from '../../utils/helpers';
import '../Lessons/Lessons.css';
import './Topics.css';

// Every topic, grouped by section: the full map of the hub. Each row opens
// the topic's notes; its Lesson link opens the topic's interactive lesson.
export default function Topics() {
  const { hub, loading, error, reload, topicsBySection } = useContent();
  const { user } = useAuth();
  const { isStudied, studiedCount } = useProgress();
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    if (!hub) return [];
    const q = query.trim().toLowerCase();
    const match = (t) => !q || `${t.title} ${t.summary}`.toLowerCase().includes(q);
    return hub.sections
      .map((s) => ({ section: s, all: topicsBySection.get(s.id) || [] }))
      .map((g) => ({ ...g, topics: g.all.filter(match) }))
      .filter((g) => g.topics.length);
  }, [hub, query, topicsBySection]);
  const navItems = useMemo(() => groups.map((g) => ({ section: g.section, count: g.topics.length })), [groups]);

  useEffect(() => {
    document.title = 'All topics · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  if (loading) return <main className="lp wrap"><div className="skeleton" style={{ height: 320 }} /></main>;
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't load the topics</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={reload}>Try again</button>
      </main>
    );
  }

  const total = hub.topics.length;
  const shown = groups.reduce((n, g) => n + g.topics.length, 0);

  return (
    <main className="lp tp wrap">
      <header className="lp-head">
        <h1>All topics</h1>
        <p className="lede">
          {total} topics in {hub.sections.length} sections, in reading order. Each one has notes with an animated
          walkthrough, a quiz and flashcards, and an interactive lesson. Not sure where to start? Follow
          the <Link to="/roadmap">roadmap</Link>. To look up a term, use the <Link to="/glossary">glossary</Link>.
        </p>
        <label className="lp-search">
          <span className="visually-hidden">Filter topics</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter: kafka, index, OAuth…" />
          <small aria-live="polite">
            {query ? `${shown} of ${total}` : user ? `${studiedCount} of ${total} studied` : `${total} topics`}
          </small>
        </label>
      </header>

      <SectionNav items={navItems} prefix="sec-" label="Topic sections" />

      {!groups.length && <p className="lp-none">No topic matches “{query}”. Try a shorter word, or <button type="button" className="lnk-btn" onClick={() => setQuery('')}>clear the filter</button>.</p>}

      {groups.map(({ section: s, all, topics }) => {
        const done = all.filter((t) => isStudied(t.slug)).length;
        return (
          <section key={s.id} id={`sec-${s.id}`} className="lp-sec secnav-target" style={sectionStyle(s)} aria-labelledby={`sec-h-${s.id}`}>
            <div className="lp-sec-h">
              <span className="no">{s.id}</span>
              <div>
                <h2 id={`sec-h-${s.id}`}>{s.name}</h2>
                <p>{s.blurb}</p>
              </div>
              {user && (
                <div className="tp-prog" title={`${done} of ${all.length} studied`}>
                  <span>{done}/{all.length}</span>
                  <div><i style={{ width: `${percent(done, all.length)}%` }} /></div>
                </div>
              )}
            </div>
            <ol className="tp-list">
              {topics.map((t) => {
                const studied = isStudied(t.slug);
                return (
                  <li key={t.slug} className={studied ? 'is-done' : undefined}>
                    <span className="tick" aria-hidden="true" />
                    <div className="tp-main">
                      <Link className="tp-t" to={`/topics/${t.slug}`}>{t.title}</Link>
                      <span className="tp-s">{t.summary}</span>
                    </div>
                    <span className="tp-min">{t.readMinutes} min{studied && <span className="visually-hidden">, studied</span>}</span>
                    {t.lesson && <Link className="tp-lsn" to={t.lesson} aria-label={`${t.title}: interactive lesson`}>Lesson</Link>}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </main>
  );
}
