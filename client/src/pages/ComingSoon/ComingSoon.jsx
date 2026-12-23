import { Link, useLocation } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import './ComingSoon.css';

// Placeholder for parts of the original site that are still being rebuilt in
// React (see docs/MIGRATION-PLAN.md). Links from the notes land here.
export default function ComingSoon({ title }) {
  const { pathname } = useLocation();
  const { hub } = useContent();
  const lesson = hub?.lessons.find((l) => l.href === pathname);

  return (
    <main className="soon wrap">
      <p className="eyebrow">Being rebuilt in React</p>
      <h1>{lesson ? lesson.title : title}</h1>
      <p>{lesson ? lesson.text : 'This part of Backend Hub moves over in the next phase of the rebuild.'}</p>
      <p className="soon-note">Every topic page already works: notes, animated walkthrough, quiz, flashcards and your own notes, with progress saved to your account.</p>
      <div className="soon-cta">
        <Link className="btn primary" to="/">Back to the roadmap</Link>
        <Link className="btn ghost" to={`/topics/${hub?.topics[0]?.slug || ''}`}>Start reading</Link>
      </div>
    </main>
  );
}
