import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import Roadmap from '../../components/Roadmap/Roadmap';
import { useSignInPath } from '../../utils/useSignInPath';
import '../Lessons/Lessons.css';

// The study plan: eight phases, each with core topics, lessons and a check.
export default function RoadmapPage() {
  const { hub, loading, error, reload } = useContent();
  const { user, canSignIn } = useAuth();
  const signInPath = useSignInPath();

  useEffect(() => {
    document.title = 'Roadmap · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  if (loading) return <main className="lp wrap"><div className="skeleton" style={{ height: 320 }} /></main>;
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't load the roadmap</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={reload}>Try again</button>
      </main>
    );
  }

  return (
    <main className="lp wrap">
      <header className="lp-head" style={{ marginBottom: 26 }}>
        <h1>Roadmap</h1>
        <p className="lede">
          {hub.roadmap.length} phases from your first Express route to interview-ready. Read each phase’s core
          topics, try their lessons, then check yourself. A phase fills in as you study its core topics and pass its API Lab exercises.
          {!user && canSignIn && <> <Link to={signInPath}>Sign in</Link> to keep your progress on every device.</>}
        </p>
      </header>
      <Roadmap />
    </main>
  );
}
