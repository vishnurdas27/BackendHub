import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { percent, sectionStyle } from '../../utils/helpers';
import { useSignInPath } from '../../utils/useSignInPath';
import { useReviewDue } from '../../utils/review';
import './Home.css';

export default function Home() {
  const { hub, loading, error, reload, topicsBySlug, topicsBySection } = useContent();
  const { user, canSignIn } = useAuth();
  const signInPath = useSignInPath();
  const { progress, studiedCount, isStudied } = useProgress();
  const due = useReviewDue();

  if (loading) return <main className="home wrap"><div className="skeleton" style={{ height: 320 }} /></main>;
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't load Backend Hub</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={reload}>Try again</button>
      </main>
    );
  }

  const total = hub.topics.length;
  const pct = percent(studiedCount, total);
  const last = progress.lastSlug && topicsBySlug.get(progress.lastSlug);

  // Where the reader is on the roadmap: the first phase not finished.
  const phases = hub.roadmap.map((p) => ({ ...p, done: p.core.filter((slug) => isStudied(slug)).length }));
  const phaseIndex = Math.max(0, phases.findIndex((p) => p.done < p.core.length));
  const phase = phases[phaseIndex];
  const nextSlug = phase.core.find((slug) => !isStudied(slug)) || phase.core[0];
  const start = last || topicsBySlug.get(nextSlug) || hub.topics[0];

  const places = [
    { to: '/topics', title: 'Topics', count: total, text: `Notes for every topic in ${hub.sections.length} sections, each with an animated walkthrough, a quiz and flashcards.` },
    { to: '/lessons', title: 'Lessons', count: hub.allLessons.length, text: 'One interactive lesson per topic: simulations and step-through animations you can click.' },
    { to: '/review', title: 'Review', count: hub.topics.reduce((n, t) => n + t.cardCount, 0), text: 'Flashcards from every topic. Cards you know come back less often; cards you miss come back soon.' },
    { to: '/practice', title: 'Practice', count: Object.values(hub.interviewCounts).reduce((a, b) => a + b, 0), text: 'Interview questions with model answers, a test for each section, step-by-step projects, and an API lab that runs in your browser.' },
    { to: '/roadmap', title: 'Roadmap', count: hub.roadmap.length, text: 'A study order in phases, from your first Express route to interview-ready.' },
  ];

  return (
    <main className="home wrap">
      <section className="hero">
        <div>
          <h1>Learn backend engineering, one topic at a time.</h1>
          <p className="lede">
            From how APIs talk to how distributed systems agree. Read a short primer, watch it animate,
            try the interactive lesson, then check yourself with a quiz.
          </p>
          <div className="cta">
            <Link className="btn primary" to={`/topics/${start.slug}`}>{last ? 'Continue' : 'Start'}: {start.title}</Link>
            <Link className="btn ghost" to="/topics">Browse all topics</Link>
          </div>
        </div>

        <aside className="you" aria-label="Your progress">
          <p className="you-phase">
            <span>Roadmap phase {phaseIndex + 1} of {phases.length}</span>
            <b>{phase.title}</b>
          </p>
          <div className="you-bar" role="img" aria-label={`${studiedCount} of ${total} topics studied`}><i style={{ width: `${pct}%` }} /></div>
          <p className="you-count">
            <b>{studiedCount}</b> of {total} topics studied
            {progress.streak > 1 && <span>, {progress.streak}-day streak</span>}
          </p>
          <div className="you-links">
            {due > 0 && <Link className="btn-s solid" to="/review">Review {due} {due === 1 ? 'card' : 'cards'} due</Link>}
            {user && <Link className="you-link" to="/dashboard">Your dashboard</Link>}
            <Link className="you-link" to="/roadmap">Open the roadmap</Link>
          </div>
          <p className="you-sync">
            {user ? 'Progress saved to your account.'
              : canSignIn ? <><Link to={signInPath}>Sign in with Google</Link> to save your progress on every device.</>
                : 'Progress is kept in this browser.'}
          </p>
        </aside>
      </section>

      <nav className="places" aria-label="Ways to study">
        {places.map((p) => (
          <Link key={p.to} to={p.to} className="place">
            <span className="place-n">{p.count}</span>
            <b>{p.title}</b>
            <p>{p.text}</p>
          </Link>
        ))}
      </nav>

      <h2 className="h-sec">Sections</h2>
      <p className="h-sub">Pick a section to see its topics. Read them in order, or jump to what you need.</p>
      <div className="secs">
        {hub.sections.map((s) => {
          const topics = topicsBySection.get(s.id) || [];
          const done = topics.filter((t) => isStudied(t.slug)).length;
          return (
            <Link key={s.id} to={`/topics#sec-${s.id}`} className="sec" style={sectionStyle(s)}>
              <span className="sec-no">{s.id}</span>
              <span className="sec-body">
                <b>{s.name}</b>
                <span>{topics.length} topics{user && done > 0 ? `, ${done} studied` : ''}</span>
              </span>
              {user && <span className="sec-bar"><i style={{ width: `${percent(done, topics.length)}%` }} /></span>}
            </Link>
          );
        })}
      </div>

      <h2 className="h-sec">Start with a lesson</h2>
      <p className="h-sub">Eight good first picks from the {hub.allLessons.length} interactive lessons. <Link to="/lessons">See them all</Link>.</p>
      <div className="lessons">
        {hub.lessons.map((l) => (
          <Link key={l.href} className="lesson" to={l.href}>
            <span className="k">{l.kicker.replace(' · Lesson', '')}</span>
            <b>{l.title}</b>
            <p>{l.text}</p>
            <svg viewBox="0 0 100 100" fill="none" stroke="#fff" strokeWidth="6" aria-hidden="true" dangerouslySetInnerHTML={{ __html: l.icon }} />
          </Link>
        ))}
      </div>

      <p className="credit">
        Notes from <a href="https://github.com/djeada/Backend-Engineers-Guide" target="_blank" rel="noopener noreferrer">Backend Engineer's Guide</a> by
        Adam Djellouli, MIT License. Primers, quizzes, flashcards, interview questions, projects, interactive lessons and this hub were added for study.
      </p>
    </main>
  );
}
