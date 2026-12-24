import { Link } from 'react-router-dom';
import { COMING_SOON } from '../../utils/routes';
import './ComingSoon.css';

// Placeholder for parts of the original site that are still being rebuilt in
// React (see docs/MIGRATION-PLAN.md). Links inside the notes land here.
export default function ComingSoon({ title }) {
  const later = COMING_SOON.filter((c) => !c.hidden && c.title !== title);

  return (
    <main className="soon wrap">
      <span className="soon-tag">Coming soon</span>
      <h1>{title}</h1>
      <p>This study tool is still moving over from the original site. Every topic and every interactive lesson works today.</p>
      <div className="soon-cta">
        <Link className="btn primary" to="/topics">Browse topics</Link>
        <Link className="btn ghost" to="/lessons">Open a lesson</Link>
      </div>
      <h2>Also on the way</h2>
      <ul className="soon-list">
        {later.map((c) => <li key={c.path}><b>{c.title}</b><span>{c.text}</span></li>)}
      </ul>
    </main>
  );
}
