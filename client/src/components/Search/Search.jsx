import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { themedColor } from '../../utils/helpers';
import './Search.css';

const MAX_RESULTS = 10;

// Wraps each match of the query in <mark>, without using innerHTML.
function Highlight({ text, query }) {
  if (!query) return text;
  const lower = text.toLowerCase();
  const parts = [];
  let i = 0;
  let at = lower.indexOf(query);
  while (at >= 0) {
    if (at > i) parts.push(text.slice(i, at));
    parts.push(<mark key={at}>{text.slice(at, at + query.length)}</mark>);
    i = at + query.length;
    at = lower.indexOf(query, i);
  }
  parts.push(text.slice(i));
  return parts;
}

// Searches the topics and the lessons: the two things that have pages.
export default function Search() {
  const { hub, sectionsById, topicsBySlug, lessonsByHref } = useContent();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);       // the results list
  const [expanded, setExpanded] = useState(false); // phones: the box itself
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);

  const entries = useMemo(() => {
    if (!hub) return [];
    // A topic also matches on what its lesson covers ("jwt" finds Authentication).
    const topics = hub.topics.map((t) => {
      const lesson = lessonsByHref.get(t.lesson);
      return {
        kind: 'Topics', href: `/topics/${t.slug}`, title: t.title, sub: t.summary, section: t.section,
        haystack: `${t.title} ${t.summary} ${lesson ? `${lesson.title} ${lesson.text}` : ''}`.toLowerCase(),
      };
    });
    const lessons = hub.allLessons.map((l) => ({
      kind: 'Lessons', href: l.href, title: l.title, sub: topicsBySlug.get(l.topic)?.title || '', section: l.section,
      haystack: `${l.title} ${l.text} ${topicsBySlug.get(l.topic)?.title || ''}`.toLowerCase(),
    }));
    return [...topics, ...lessons];
  }, [hub, topicsBySlug, lessonsByHref]);

  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!q) return [];
    const words = q.split(/\s+/);
    const rank = (e) => {
      const t = e.title.toLowerCase();
      return (t.startsWith(q) ? 0 : t.includes(q) ? 1 : 2) + (e.kind === 'Lessons' ? 0.5 : 0);
    };
    const found = entries.filter((e) => words.every((w) => e.haystack.includes(w)))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, MAX_RESULTS);
    // Topics first, then lessons, each in rank order.
    return [...found.filter((e) => e.kind === 'Topics'), ...found.filter((e) => e.kind === 'Lessons')];
  }, [entries, q]);

  const close = () => { setOpen(false); setExpanded(false); setQuery(''); inputRef.current?.blur(); };

  // "/" jumps to search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '') && !document.activeElement?.isContentEditable) {
        e.preventDefault();
        setExpanded(true);
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open && !expanded) return undefined;
    const onDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) { setOpen(false); setExpanded(false); }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, expanded]);

  useEffect(() => { if (expanded) inputRef.current?.focus(); }, [expanded]);

  const go = (entry) => { close(); navigate(entry.href); };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter' && results[selected]) { e.preventDefault(); go(results[selected]); }
    else if (e.key === 'Escape') close();
  };

  return (
    <div className={`search${expanded ? ' open' : ''}`} ref={boxRef}>
      <button type="button" className="search-toggle" aria-label="Search topics and lessons" onClick={() => setExpanded(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
      <div className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search topics and lessons"
          aria-label="Search topics and lessons"
          role="combobox"
          aria-expanded={open && Boolean(q)}
          aria-controls="search-results"
          aria-autocomplete="list"
          onChange={(e) => { setQuery(e.target.value); setSelected(0); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {!query && <kbd className="search-kbd" aria-hidden="true">/</kbd>}
        <button type="button" className="search-cancel" onClick={close}>Cancel</button>
      </div>
      {open && q && (
        <div className="results" id="search-results" role="listbox" aria-label="Search results">
          {results.length === 0 && <div className="empty">Nothing matches “{query.trim()}”. Try a shorter word, like “cache” or “auth”.</div>}
          {results.map((r, i) => (
            <div key={r.href + r.title} className="r-wrap">
              {(i === 0 || results[i - 1].kind !== r.kind) && <div className="r-group">{r.kind}</div>}
              <a
                href={r.href}
                role="option"
                aria-selected={i === selected}
                className={i === selected ? 'sel' : ''}
                onMouseEnter={() => setSelected(i)}
                onClick={(e) => { e.preventDefault(); go(r); }}
              >
                <i className="r-dot" style={{ background: themedColor(sectionsById.get(r.section)?.color) }} aria-hidden="true" />
                <span className="r-t"><Highlight text={r.title} query={q} /></span>
                <span className="r-s">{r.sub}</span>
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
