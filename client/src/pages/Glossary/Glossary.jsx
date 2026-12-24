import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { glossaryId } from '../../utils/helpers';
import '../Lessons/Lessons.css';
import './Glossary.css';

// Backend terms in one line each, A to Z, each linked to the topic that
// explains it. The notes underline these words and open the same definitions.
export default function Glossary() {
  const { hub, loading, topicsBySlug } = useContent();
  const { hash } = useLocation();
  const [query, setQuery] = useState('');

  useEffect(() => {
    document.title = 'Glossary · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (hub?.glossary || [])
      .filter((g) => !q || `${g.term} ${g.definition}`.toLowerCase().includes(q))
      .sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }));
    const byLetter = new Map();
    for (const g of list) {
      const letter = g.term[0].toUpperCase();
      if (!byLetter.has(letter)) byLetter.set(letter, []);
      byLetter.get(letter).push(g);
    }
    return [...byLetter];
  }, [hub, query]);

  // Arriving from a definition pop-up (#g-acid): bring the term into view.
  useEffect(() => {
    if (!hub || !hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'center' });
  }, [hub, hash]);

  if (loading || !hub) return <main className="lp gl-page wrap"><div className="skeleton" style={{ height: 320 }} /></main>;
  const shown = groups.reduce((n, [, list]) => n + list.length, 0);
  const target = hash ? decodeURIComponent(hash.slice(1)) : '';

  return (
    <main className="lp gl-page wrap">
      <header className="lp-head">
        <h1>Glossary</h1>
        <p className="lede">
          {hub.glossary.length} backend terms in one line each. In the topic notes, words with a dotted
          underline open these definitions.
        </p>
        <label className="lp-search">
          <span className="visually-hidden">Filter terms</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter: idempotent, cache, quorum…" />
          <small aria-live="polite">{query ? `${shown} of ${hub.glossary.length}` : `${hub.glossary.length} terms`}</small>
        </label>
      </header>

      {!query && (
        <nav className="gl-az" aria-label="Jump to a letter">
          {groups.map(([letter]) => <a key={letter} href={`#gl-${letter}`}>{letter}</a>)}
        </nav>
      )}

      {!shown && (
        <p className="lp-none">No term matches “{query}”. <button type="button" className="lnk-btn" onClick={() => setQuery('')}>Clear the filter</button></p>
      )}

      {groups.map(([letter, list]) => (
        <section key={letter} className="gl-group" aria-labelledby={`gl-${letter}`}>
          <h2 id={`gl-${letter}`}>{letter}</h2>
          <dl>
            {list.map((g) => {
              const id = glossaryId(g.term);
              const topic = topicsBySlug.get(g.slug);
              return (
                <div key={g.term} id={id} className={target === id ? 'is-target' : undefined}>
                  <dt>{g.term}</dt>
                  <dd>
                    {g.definition}
                    {topic && <> <Link to={`/topics/${topic.slug}`}>{topic.title}</Link></>}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </main>
  );
}
