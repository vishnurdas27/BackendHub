import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { useInterview } from '../../utils/interview';
import { useLab } from '../../utils/lab';
import { usePractice } from '../../utils/practice';
import './Practice.css';

// Where to practise once the notes are read: interview questions, section
// tests, projects, labs and the API Lab, each with the person's progress.
export default function Practice() {
  const { hub, loading } = useContent();
  const { answers, loaded, canSave } = useInterview();
  const practice = usePractice();
  const lab = useLab();

  useEffect(() => {
    document.title = 'Practice · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  if (loading || !hub) return <main className="pr wrap"><div className="skeleton" style={{ height: 320 }} /></main>;

  const questions = Object.values(hub.interviewCounts).reduce((a, b) => a + b, 0);
  const ready = Object.values(answers).filter((a) => a.confident).length;
  const taken = hub.tests.filter((t) => practice.tests[t.id]).length;
  const steps = hub.projects.reduce((n, p) => n + p.steps, 0);
  const labPassed = hub.lab.exercises.filter((x) => lab.results[x.id]?.passed).length;
  const labTried = hub.lab.exercises.filter((x) => lab.results[x.id]).length;
  const places = [
    {
      to: '/interview',
      title: 'Interview prep',
      count: questions,
      unit: 'questions',
      text: 'Questions from every topic, basic to advanced. Write your answer, compare it with the model answer, and tick the ones you could answer.',
      yours: canSave && loaded && `You can answer ${ready} of ${questions}`,
    },
    {
      to: '/tests',
      title: 'Section tests',
      count: hub.tests.length,
      unit: 'tests',
      text: 'One per section: mixed questions across its topics, with a breakdown that shows which topics to go back to.',
      yours: practice.loaded && taken > 0 && `You've taken ${taken} of ${hub.tests.length}`,
    },
    {
      to: '/projects',
      title: 'Practice projects',
      count: hub.projects.length,
      unit: 'projects',
      text: 'Build real APIs with Node.js, Express and PostgreSQL, step by step, one or more for each section.',
      yours: practice.loaded && practice.steps.length > 0 && `${practice.steps.length} of ${steps} steps done`,
    },
    {
      to: '/labs',
      title: 'Hands-on labs',
      count: hub.library.labs,
      unit: 'labs',
      text: 'Guided mini-projects you run on your own machine: each strings several code examples into one walkthrough.',
    },
    {
      to: '/lab',
      title: 'API Lab',
      count: hub.lab.exercises.length,
      unit: 'exercises',
      text: 'Write Express and PostgreSQL code in the browser, send requests, and pass the tests.',
      yours: lab.loaded && labTried > 0 && `${labPassed} of ${hub.lab.exercises.length} passed`,
    },
  ];

  return (
    <main className="pr wrap">
      <header className="pr-head">
        <h1>Practice</h1>
        <p className="lede">Reading is half of it. Check you can explain it, connect it and build it.</p>
      </header>
      <ul className="pr-list">
        {places.map((p) => (
          <li key={p.title}>
            <Link className="pr-item" to={p.to}>
              <span className="pr-n">{p.count}<small>{p.unit}</small></span>
              <span className="pr-body">
                <b>{p.title}</b>
                <span>{p.text}</span>
                {p.yours && <span className="pr-yours">{p.yours}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="pr-also">
        To look things up: {hub.library.code} <Link to="/code">code examples</Link>, runnable scripts with their
        output, and the <Link to="/glossary">glossary</Link> of {hub.glossary.length} terms. For what you've
        read: <Link to="/review">flashcard review</Link> and the quiz at the end of every topic.
      </p>
    </main>
  );
}
