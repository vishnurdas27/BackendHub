import { useEffect, useMemo, useRef } from 'react';
import { sectionStyle } from '../../utils/helpers';
import { useActiveHeading } from '../../utils/useActiveHeading';
import './SectionNav.css';

// A sticky row of the page's sections. The one being read is marked, and its
// chip is kept in view when the row scrolls sideways (phones).
// items: [{ section, count }]; each section's block has id `${prefix}${section.id}`.
export default function SectionNav({ items, prefix, label = 'Sections' }) {
  const ids = useMemo(() => items.map((i) => `${prefix}${i.section.id}`), [items, prefix]);
  const active = useActiveHeading(ids, { top: 130 });
  const bar = useRef(null);

  useEffect(() => {
    const chip = active && bar.current?.querySelector(`[href="#${active}"]`);
    if (chip) bar.current.scrollTo({ left: chip.offsetLeft - (bar.current.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [active]);

  return (
    <nav className="secnav" aria-label={label} ref={bar}>
      {items.map(({ section: s, count }) => {
        const id = `${prefix}${s.id}`;
        return (
          <a key={s.id} href={`#${id}`} style={sectionStyle(s)} className={active === id ? 'on' : undefined} aria-current={active === id ? 'true' : undefined}>
            <i aria-hidden="true" />{s.name}{count != null && <small>{count}</small>}
          </a>
        );
      })}
    </nav>
  );
}
