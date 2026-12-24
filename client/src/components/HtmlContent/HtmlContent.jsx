import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../../utils/theme';

// The Mermaid diagrams set light colours in their own %%{init}%% line (the
// Data Formats section's palette). On the dark theme each is swapped for its
// dark partner, as in styles/globals.css.
const DARK_DIAGRAM = {
  '#F5ECE2': '#332D2C', // node fill: the section's tint
  '#8A5A2B': '#BFA48A', // node border: the section's colour, lifted
  '#152033': '#E7ECF4', // text
  '#5A6678': '#94A1B6', // lines
  '#F5F7FB': '#1E2839',
  '#FFFFFF': '#171F2D',
};
const forTheme = (source, theme) => (theme === 'dark'
  ? source.replace(/#[0-9A-Fa-f]{6}\b/g, (hex) => DARK_DIAGRAM[hex.toUpperCase()] || hex)
  : source);

// Renders study content that arrives as HTML from our own API (built from the
// original site's pages by server/scripts/extract-content.js; it is trusted,
// never user input). Adds what the static site did with scripts: copy buttons
// on code blocks, Mermaid diagrams, in-app navigation for internal links, and
// new tabs for outside links.
export default function HtmlContent({ html, className, as: Tag = 'div', ...rest }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const theme = useTheme();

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
    return undefined;
  }, [html]);

  // Mermaid diagrams, drawn again when the theme changes. Mermaid is large,
  // so it loads only on the few pages that use it.
  useEffect(() => {
    const diagrams = [...(ref.current?.querySelectorAll('pre.mermaid') || [])];
    if (!diagrams.length) return undefined;
    let cancelled = false;
    diagrams.forEach((pre) => {
      if (pre.dataset.src === undefined) pre.dataset.src = pre.textContent;
      pre.textContent = forTheme(pre.dataset.src, theme);
      pre.removeAttribute('data-processed');
    });
    import('mermaid').then(({ default: mermaid }) => {
      if (cancelled) return;
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: theme === 'dark' ? 'dark' : 'neutral' });
      mermaid.run({ nodes: diagrams }).catch(() => { /* leave the diagram source visible */ });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [html, theme]);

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
