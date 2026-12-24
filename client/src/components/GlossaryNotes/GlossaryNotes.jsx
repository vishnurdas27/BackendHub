import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import HtmlContent from '../HtmlContent/HtmlContent';
import { glossaryId } from '../../utils/helpers';
import './GlossaryNotes.css';

// Where a glossary word is never marked: code, links, headings and figures.
const SKIP = 'pre,code,a,h1,h2,h3,h4,h5,h6,mark,.gl,th,.mermaid,figure,button,svg';
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// Marks the first use of each glossary term in the notes ("ACID", "API
// gateway"…) with a dotted underline; clicking it shows the one-line
// definition. The topic's own terms are left alone.
function markTerms(root, terms) {
  if (!terms.length) return;
  const byKey = new Map(terms.map((t) => [t.key.toLowerCase(), t]));
  const re = new RegExp(`(^|[^A-Za-z0-9])(${[...byKey.values()].map((t) => escapeRe(t.key)).sort((a, b) => b.length - a.length).join('|')})(?![A-Za-z0-9])`, 'gi');
  // Already marked (the effect can run twice on the same notes): keep those.
  const used = new Set([...root.querySelectorAll('.gl')].map((el) => el.dataset.term));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (!node.parentElement || node.parentElement.closest(SKIP)) continue;
    const text = node.nodeValue;
    const parts = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const key = m[2].toLowerCase();
      if (used.has(key) || !byKey.has(key)) continue;
      used.add(key);
      const start = m.index + m[1].length;
      parts.push([start, start + m[2].length, key]);
    }
    if (!parts.length) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const [start, end, key] of parts) {
      frag.appendChild(document.createTextNode(text.slice(last, start)));
      const span = document.createElement('span');
      span.className = 'gl';
      span.tabIndex = 0;
      span.setAttribute('role', 'button');
      span.setAttribute('aria-haspopup', 'dialog');
      span.dataset.term = key;
      span.textContent = text.slice(start, end);
      frag.appendChild(span);
      last = end;
    }
    frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
}

export default function GlossaryNotes({ html, slug, className = 'notes' }) {
  const { hub, topicsBySlug } = useContent();
  const wrap = useRef(null);
  const pop = useRef(null);
  const [open, setOpen] = useState(null); // { term, left, top, below }

  const terms = useMemo(() => (hub?.glossary || [])
    .filter((g) => g.slug !== slug)
    .map((g) => ({ ...g, key: g.term.replace(/\s*\(.*\)\s*$/, '') })), [hub, slug]);
  const byKey = useMemo(() => new Map(terms.map((t) => [t.key.toLowerCase(), t])), [terms]);

  useEffect(() => {
    if (wrap.current) markTerms(wrap.current, terms);
  }, [html, terms]);

  useEffect(() => {
    if (!open) return undefined;
    const y = window.scrollY;
    const close = () => setOpen(null);
    const onDoc = (e) => { if (!pop.current?.contains(e.target) && !e.target.closest?.('.gl')) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const onScroll = () => { if (Math.abs(window.scrollY - y) > 80) close(); };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [open]);

  const show = (el) => {
    const term = byKey.get(el.dataset.term);
    if (!term) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    setOpen({
      term,
      width,
      left: Math.min(window.innerWidth - width - 12, Math.max(12, r.left)),
      top: r.bottom + 8,
      above: window.innerHeight - r.bottom < 200 ? window.innerHeight - r.top + 8 : null,
    });
  };
  const onClick = (e) => {
    const el = e.target.closest('.gl');
    if (el) show(el);
  };
  const onKeyDown = (e) => {
    const el = e.target.closest?.('.gl');
    if (el && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      show(el);
    }
  };

  const topic = open && topicsBySlug.get(open.term.slug);
  return (
    // The notes are read-only text; the marked words inside are buttons.
    <div ref={wrap} onClick={onClick} onKeyDown={onKeyDown}>
      <HtmlContent as="article" className={className} html={html} />
      {open && (
        <div
          ref={pop}
          className="gl-pop"
          role="dialog"
          aria-label={`${open.term.term}: definition`}
          style={{ left: open.left, width: open.width, ...(open.above != null ? { bottom: open.above } : { top: open.top }) }}
        >
          <b>{open.term.term}</b>
          <p>{open.term.definition}</p>
          <p className="gl-links">
            {topic && <Link to={`/topics/${topic.slug}`} onClick={() => setOpen(null)}>{topic.title}</Link>}
            <Link to={`/glossary#${glossaryId(open.term.term)}`} onClick={() => setOpen(null)}>Glossary</Link>
          </p>
        </div>
      )}
    </div>
  );
}
