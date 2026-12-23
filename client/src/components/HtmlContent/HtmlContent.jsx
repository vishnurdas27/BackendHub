import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

// Renders study content that arrives as HTML from our own API (built from the
// original site's pages by server/scripts/extract-content.js; it is trusted,
// never user input). Adds what the static site did with scripts: copy buttons
// on code blocks, Mermaid diagrams, in-app navigation for internal links, and
// new tabs for outside links.
export default function HtmlContent({ html, className, as: Tag = 'div', ...rest }) {
  const ref = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;

    root.querySelectorAll('.blk-h').forEach((head) => {
      if (head.querySelector('.copy')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'copy';
      btn.textContent = 'Copy';
      head.appendChild(btn);
    });

    root.querySelectorAll('a[href^="http"]').forEach((a) => {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });

    // Mermaid is large, so it loads only on the few pages that use it.
    const diagrams = [...root.querySelectorAll('pre.mermaid:not([data-processed])')];
    let cancelled = false;
    if (diagrams.length) {
      import('mermaid').then(({ default: mermaid }) => {
        if (cancelled) return;
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral' });
        mermaid.run({ nodes: diagrams }).catch(() => { /* leave the diagram source visible */ });
      }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [html]);

  const onClick = (e) => {
    const copy = e.target.closest('.copy');
    if (copy) {
      const pre = copy.closest('.blk')?.querySelector('pre');
      if (pre && navigator.clipboard) {
        navigator.clipboard.writeText(pre.textContent).then(() => {
          copy.textContent = 'Copied';
          setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
        }).catch(() => {});
      }
      return;
    }
    const link = e.target.closest('a[href]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = link.getAttribute('href');
    if (href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      navigate(href);
    }
  };

  return <Tag ref={ref} className={className} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} {...rest} />;
}
