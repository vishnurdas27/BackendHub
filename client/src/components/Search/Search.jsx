import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import './Search.css';

const MAX_RESULTS = 12;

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

export default function Search() {
  const { hub, sectionsById } = useContent();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);

  // Topics first (title, then summary), then everything else the site lists.
  const entries = useMemo(() => {
    if (!hub) return [];
    const topics = hub.topics.map((t) => ({
      href: `/topics/${t.slug}`,
      title: t.title,
      sub: `${sectionsById.get(t.section)?.name || ''} · ${t.summary}`,
      haystack: `${t.title} ${t.summary}`.toLowerCase(),
    }));
    const seen = new Set(topics.map((t) => t.href));
    const others = hub.search
      .filter((e) => !seen.has(e.href.split('#')[0]))
      .map((e) => ({ ...e, haystack: `${e.title} ${e.sub}`.toLowerCase() }));
    return [...topics, ...others];
  }, [hub, sectionsById]);

  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!q) return [];
    const words = q.split(/\s+/);
    return entries
      .filter((e) => words.every((w) => e.haystack.includes(w)))
      .sort((a, b) => Number(!a.title.toLowerCase().includes(q)) - Number(!b.title.toLowerCase().includes(q)))
      .slice(0, MAX_RESULTS);
  }, [entries, q]);

  // "/" jumps to search from anywhere (as on the original site).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const go = (entry) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    navigate(entry.href);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter' && results[selected]) { e.preventDefault(); go(results[selected]); }
    else if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); }
  };

  return (
    <div className="search" ref={boxRef}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input
        ref={inputRef}
        type="search"
        value={query}
        placeholder={`Search ${hub ? hub.topics.length : ''} topics… ( / )`}
        aria-label="Search topics"
        aria-expanded={open && Boolean(q)}
        aria-controls="search-results"
        onChange={(e) => { setQuery(e.target.value); setSelected(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {open && q && (
        <div className="results" id="search-results" role="listbox">
          {results.length === 0 && <div className="empty">No matches for “{query.trim()}”.</div>}
          {results.map((r, i) => (
            <a
              key={r.href + r.title}
              href={r.href}
              role="option"
              aria-selected={i === selected}
              className={i === selected ? 'sel' : ''}
              onMouseEnter={() => setSelected(i)}
              onClick={(e) => { e.preventDefault(); go(r); }}
            >
              <div className="r-t"><Highlight text={r.title} query={q} /></div>
              <div className="r-s">{r.sub}</div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
