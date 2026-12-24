import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/axios';
import HtmlContent from '../../components/HtmlContent/HtmlContent';
import { useLab } from '../../utils/lab';
import { fetchOnce } from '../../utils/practice';
import '../../lab/lab.css';
import './Lab.css';
import './LabDark.css';

// Marks each exercise card with the person's result, applies the filter, and
// fills the counts and the "Continue" link, on the home page's markup from
// the original site (the old page did this with an inline script).
function paint(root, index, results, filter) {
  let done = 0;
  root.querySelectorAll('[data-ex]').forEach((card) => {
    const r = results[card.dataset.ex];
    const status = card.querySelector('[data-st]');
    if (r?.passed) {
      done += 1;
      status.textContent = 'Passed ✓';
      status.className = 'exc-st ok';
    } else if (r) {
      status.textContent = `${r.best}/${r.total}`;
      status.className = 'exc-st part';
    } else {
      status.textContent = '';
      status.className = 'exc-st';
    }
    card.classList.toggle('done', Boolean(r?.passed));
    const companies = `,${card.dataset.cos},`;
    card.hidden = !(filter === 'all'
      || (filter === 'asked' && card.dataset.asked === '1')
      || (filter === 'todo' && !r?.passed)
      || (filter.startsWith('co:') && companies.includes(`,${filter.slice(3)},`)));
  });
  root.querySelectorAll('[data-track-sec]').forEach((sec) => {
    const track = index.filter((x) => x.tr === sec.dataset.trackSec);
    const passed = track.filter((x) => results[x.id]?.passed).length;
    sec.querySelector('[data-track-cnt]').textContent = `${passed}/${track.length} passed`;
    sec.hidden = !sec.querySelector('[data-ex]:not([hidden])');
  });
  root.querySelectorAll('[data-f]').forEach((b) => {
    b.classList.toggle('on', b.dataset.f === filter);
    b.setAttribute('aria-pressed', String(b.dataset.f === filter));
  });
  const count = root.querySelector('[data-lab-done]');
  if (count) count.textContent = String(done);
  const bar = root.querySelector('[data-lab-bar]');
  if (bar) bar.style.width = `${Math.round((done / index.length) * 100)}%`;
  const next = index.find((x) => !results[x.id]?.passed);
  const cont = root.querySelector('[data-lab-continue]');
  if (cont) {
    if (!next) {
      cont.setAttribute('href', '/lab/sandbox');
      cont.textContent = 'All passed: open the sandbox';
    } else if (done || results[next.id]) {
      cont.setAttribute('href', `/lab/${next.id}`);
      cont.textContent = `Continue: ${next.t}`;
    }
  }
}

export default function LabHome() {
  const [home, setHome] = useState({ data: null, error: '' });
  const [filter, setFilter] = useState('all');
  const lab = useLab();
  const ref = useRef(null);

  useEffect(() => {
    document.title = 'API Lab · Backend Hub';
    let cancelled = false;
    fetchOnce('/content/lab')
      .then((data) => { if (!cancelled) setHome({ data, error: '' }); })
      .catch((err) => { if (!cancelled) setHome({ data: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (ref.current && home.data) paint(ref.current, home.data.index, lab.results, filter);
  }, [home.data, lab.results, filter]);

  const onClick = (e) => {
    const button = e.target.closest('[data-f]');
    if (button) setFilter(button.dataset.f);
  };

  if (home.error) {
    return (
      <div className="page-state wrap">
        <h1>Couldn’t load the API Lab</h1>
        <p>{home.error}</p>
      </div>
    );
  }
  if (!home.data) {
    return (
      <div className="wrap" aria-busy="true" style={{ paddingBlock: 28 }}>
        <div className="skeleton" style={{ height: 220, marginBottom: 18 }} />
        <div className="skeleton" style={{ height: 420 }} />
      </div>
    );
  }
  return (
    <div className="labx" ref={ref} onClick={onClick}>
      {lab.loaded && !lab.signedIn && (
        <p className="lab-local wrap">Your code and test results are kept in this browser. <Link to="/login">Sign in</Link> to keep them in your account.</p>
      )}
      <HtmlContent html={home.data.html} />
    </div>
  );
}
