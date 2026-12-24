import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { errorMessage } from '../../api/axios';
import { useContent } from '../../context/ContentContext';
import HtmlContent from '../../components/HtmlContent/HtmlContent';
import SectionNav from '../../components/SectionNav/SectionNav';
import { fetchOnce } from '../../utils/practice';
import { sectionStyle } from '../../utils/helpers';
import '../Lessons/Lessons.css';
import './Library.css';

const PAGES = {
  code: {
    title: 'Code examples',
    open: 'Show code',
    lede: 'Small, runnable Python and Bash programs that show the ideas from the notes in action. Most use only the standard library, and the output shown is from a real run.',
    filter: 'Filter: cache, quorum, jwt…',
  },
  labs: {
    title: 'Hands-on labs',
    open: 'Open lab',
    lede: 'Guided mini-projects that string several code examples into a walkthrough you run on your own machine with Python 3 and Bash (the Grafana lab also uses Docker).',
    filter: 'Filter: reliability, caching…',
  },
};

// One example or lab. Its body (notes and highlighted code, sometimes long)
// is fetched the first time it's opened.
function Item({ name, item, startOpen, sectionsById }) {
  const [body, setBody] = useState({ html: null, error: '' });
  const [opened, setOpened] = useState(startOpen);
  const section = item.section && sectionsById.get(item.section);

  useEffect(() => {
    if (!opened || body.html) return undefined;
    let cancelled = false;
    fetchOnce(`/content/${name}/${item.id}`)
      .then((data) => { if (!cancelled) setBody({ html: data.html, error: '' }); })
      .catch((err) => { if (!cancelled) setBody({ html: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [opened, body.html, name, item.id]);

  return (
    <details
      className="lib-item"
      id={item.id}
      open={startOpen}
      style={section ? sectionStyle(section) : undefined}
      onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}
    >
      <summary>
        <span className="lib-t">{item.title}</span>
        <span className="lib-d">{item.description}</span>
        <span className="lib-x" aria-hidden="true">{PAGES[name].open}</span>
      </summary>
      <div className="lib-b">
        {body.html && <HtmlContent className="notes lib-notes" html={body.html} />}
        {!body.html && !body.error && <div className="skeleton" style={{ height: 140, marginTop: 12 }} />}
        {body.error && <p className="lib-err">Couldn't load this: {body.error}</p>}
      </div>
    </details>
  );
}

export default function Library({ name }) {
  const page = PAGES[name];
  const { sectionsById } = useContent();
  const { hash } = useLocation();
  const [state, setState] = useState({ data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    document.title = `${page.title} · Backend Hub`;
    return () => { document.title = 'Backend Hub'; };
  }, [page.title]);

  useEffect(() => {
    let cancelled = false;
    fetchOnce(`/content/${name}`)
      .then((data) => { if (!cancelled) setState({ data, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ data: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [name, attempt]);

  const { data } = state;
  const target = hash ? decodeURIComponent(hash.slice(1)) : '';
  // Arriving at /code#x-…: open that example and bring it into view.
  useEffect(() => {
    if (data && target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [data, target]);

  const groups = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const items = data.items.filter((i) => !q || `${i.title} ${i.description}`.toLowerCase().includes(q));
    const bySection = new Map();
    for (const i of items) {
      const key = i.section || '';
      if (!bySection.has(key)) bySection.set(key, []);
      bySection.get(key).push(i);
    }
    return [...bySection].map(([id, list]) => ({ section: sectionsById.get(id) || null, items: list }));
  }, [data, query, sectionsById]);
  const navItems = useMemo(() => groups.filter((g) => g.section).map((g) => ({ section: g.section, count: g.items.length })), [groups]);
  const shown = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <main className="lp lib wrap">
      <nav className="crumb" aria-label="Breadcrumb"><Link to="/practice">Practice</Link><span>/</span><span>{page.title}</span></nav>
      <header className="lp-head">
        <h1>{page.title}</h1>
        <p className="lede">{data ? `${data.items.length} ${name === 'code' ? 'examples' : 'labs'}. ` : ''}{page.lede}</p>
        {data && (
          <label className="lp-search">
            <span className="visually-hidden">Filter</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={page.filter} />
            {query && <small aria-live="polite">{shown} of {data.items.length}</small>}
          </label>
        )}
      </header>

      {state.error && (
        <div className="page-state">
          <h2>Couldn't load this page</h2>
          <p>{state.error}</p>
          <button type="button" className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}
      {!data && !state.error && <div className="skeleton" style={{ height: 420, marginTop: 24 }} />}

      {data && (
        <>
          {data.intro && <HtmlContent className="notes lib-intro" html={data.intro} />}
          {navItems.length > 1 && <SectionNav items={navItems} prefix={`${name}-sec-`} label={`${page.title} by section`} />}
          {!shown && <p className="lp-none">Nothing matches “{query}”. <button type="button" className="lnk-btn" onClick={() => setQuery('')}>Clear the filter</button></p>}
          {groups.map(({ section, items }) => (
            <section
              key={section?.id || 'all'}
              id={section ? `${name}-sec-${section.id}` : undefined}
              className={section ? 'lp-sec secnav-target' : 'lp-sec'}
              style={section ? sectionStyle(section) : undefined}
            >
              {section && (
                <div className="lp-sec-h">
                  <span className="no">{section.id}</span>
                  <div><h2>{section.name}</h2></div>
                </div>
              )}
              {items.map((i) => (
                <Item key={i.id} name={name} item={i} startOpen={i.id === target} sectionsById={sectionsById} />
              ))}
            </section>
          ))}
        </>
      )}
    </main>
  );
}
