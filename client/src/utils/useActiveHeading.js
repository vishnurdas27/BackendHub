import { useEffect, useState } from 'react';

// Which of the given headings is being read: the first one inside the top
// third of the screen.
export function useActiveHeading(ids) {
  const [active, setActive] = useState(null);

  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length || !('IntersectionObserver' in window)) return undefined;
    const visible = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => visible.set(e.target.id, e.isIntersecting));
      const first = els.find((el) => visible.get(el.id));
      if (first) setActive(first.id);
    }, { rootMargin: '-70px 0px -65% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids]);

  return active;
}
