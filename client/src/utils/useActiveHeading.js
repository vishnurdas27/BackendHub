import { useEffect, useState } from 'react';

// Which of the given element ids is being read: the first one in the band
// just below the sticky bars. `top` is how far down that band starts.
export function useActiveHeading(ids, { top = 70 } = {}) {
  const [active, setActive] = useState(null);

  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length || !('IntersectionObserver' in window)) return undefined;
    const visible = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => visible.set(e.target.id, e.isIntersecting));
      const first = els.find((el) => visible.get(el.id));
      if (first) setActive(first.id);
    }, { rootMargin: `-${top}px 0px -65% 0px` });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids, top]);

  return active;
}
