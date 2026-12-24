import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/axios';
import { useContent } from '../../context/ContentContext';
import HtmlContent from '../../components/HtmlContent/HtmlContent';
import { fetchOnce, usePractice } from '../../utils/practice';
import { useSignInPath } from '../../utils/useSignInPath';
import { sectionStyle } from '../../utils/helpers';
import '../../components/Quiz/Quiz.css';
import './Tests.css';

function verdict(score, total) {
  const share = score / total;
  if (share >= 0.8) return "Strong. You're ready to move on.";
  if (share >= 0.6) return 'A good base. Go back over the topics you missed, then take it again.';
  return 'Worth another pass through the notes and flashcards first.';
}

// What was missed, topic by topic, so the next step is obvious.
function Result({ test, picked, saved, onRetake, resultRef }) {
  const { topicsBySlug, hub } = useContent();
  const signInPath = useSignInPath();
  const { canSave } = usePractice();
  const score = test.questions.filter((q, i) => picked[i] === q.answer).length;
  const byTopic = new Map();
  test.questions.forEach((q, i) => {
    const row = byTopic.get(q.topic) || { right: 0, total: 0 };
    row.total += 1;
    if (picked[i] === q.answer) row.right += 1;
    byTopic.set(q.topic, row);
  });
  const rows = [...byTopic].sort((a, b) => (a[1].right / a[1].total) - (b[1].right / b[1].total));
  const index = hub.tests.findIndex((t) => t.id === test.id);
  const next = hub.tests[index + 1];

  return (
    <section className="tr" ref={resultRef} aria-labelledby="tr-h" tabIndex={-1}>
      <h2 id="tr-h"><b>{score}</b> of {test.questions.length}</h2>
      <p className="tr-verdict">{verdict(score, test.questions.length)}</p>
      {saved && saved.attempts > 1 && <p className="tr-best">Your best is {saved.best} of {saved.total}, over {saved.attempts} tries.</p>}
      {!canSave && <p className="tr-best"><Link to={signInPath}>Sign in</Link> to keep your scores.</p>}
      <h3>By topic</h3>
      <ul className="tr-topics">
        {rows.map(([slug, r]) => (
          <li key={slug} className={r.right < r.total ? 'is-miss' : 'is-ok'}>
            <Link to={`/topics/${slug}`}>{topicsBySlug.get(slug)?.title || slug}</Link>
            <span>{r.right} of {r.total}</span>
          </li>
        ))}
      </ul>
      <div className="tr-acts">
        <button type="button" className="btn primary" onClick={onRetake}>Take it again</button>
        {next && <Link className="btn ghost" to={`/tests/${next.id}`}>Next: {next.title.replace(/ section test$/, '')}</Link>}
      </div>
    </section>
  );
}

function TestBody({ id }) {
  const { sectionsById } = useContent();
  const { tests: results, saveTest } = usePractice();
  const [state, setState] = useState({ test: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState({});
  const [round, setRound] = useState(0);
  const resultRef = useRef(null);
  const topRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetchOnce(`/content/tests/${id}`)
      .then((test) => { if (!cancelled) setState({ test, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ test: null, error: err.response?.status === 404 ? 'There is no such test.' : errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  const { test } = state;
  useEffect(() => {
    document.title = `${test ? test.title : 'Section test'} · Backend Hub`;
    return () => { document.title = 'Backend Hub'; };
  }, [test]);

  if (state.error) {
    return (
      <main className="page-state">
        <h1>Couldn't open this test</h1>
        <p>{state.error}</p>
        <div className="tr-acts">
          <button type="button" className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          <Link className="btn ghost" to="/tests">All section tests</Link>
        </div>
      </main>
    );
  }
  if (!test) return <main className="tt wrap"><div className="skeleton" style={{ height: 420 }} /></main>;

  const total = test.questions.length;
  const answered = Object.keys(picked).length;
  const score = test.questions.filter((q, i) => picked[i] === q.answer).length;
  const finished = answered === total;
  const saved = results[id];
  const section = sectionsById.get(test.section);

  const choose = (qi, oi) => {
    if (picked[qi] !== undefined) return;
    const next = { ...picked, [qi]: oi };
    setPicked(next);
    if (Object.keys(next).length === total) {
      saveTest(id, test.questions.filter((q, i) => next[i] === q.answer).length);
      requestAnimationFrame(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        resultRef.current?.focus({ preventScroll: true });
      });
    }
  };
  const retake = () => {
    setPicked({});
    setRound((r) => r + 1);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="tt wrap" style={section ? sectionStyle(section) : undefined}>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link to="/practice">Practice</Link><span>/</span><Link to="/tests">Section tests</Link><span>/</span><span>{section?.name}</span>
      </nav>
      <header className="tt-head" ref={topRef}>
        <span className="tt-no">{test.section}</span>
        <div>
          <h1>{test.title}</h1>
          <p className="lede">{test.description}</p>
        </div>
      </header>

      <section className="quiz tt-quiz" aria-label="Questions">
        <p className="sub tt-bar">
          <span className="score">{score} / {total}</span>
          <span>{answered < total ? `${total - answered} to go` : 'Done'}</span>
          {saved && <span>Your best: {saved.best} / {saved.total}</span>}
        </p>
        {test.questions.map((q, qi) => {
          const choice = picked[qi];
          const done = choice !== undefined;
          return (
            <div className="qq" key={`${round}-${qi}`}>
              <p className="qt"><span className="tt-qn">{qi + 1}.</span> <span dangerouslySetInnerHTML={{ __html: q.question }} /></p>
              <div className="opts">
                {q.options.map((opt, oi) => {
                  let cls = '';
                  if (done && oi === q.answer) cls = 'right';
                  else if (done && oi === choice) cls = 'wrong';
                  return (
                    <button key={oi} type="button" className={cls} disabled={done} onClick={() => choose(qi, oi)}
                      aria-pressed={choice === oi} dangerouslySetInnerHTML={{ __html: opt }} />
                  );
                })}
              </div>
              {done && (
                <div className="why" role="status">
                  <b>{choice === q.answer ? 'Correct. ' : 'Not quite. '}</b>
                  <HtmlContent as="span" html={q.why} />
                </div>
              )}
            </div>
          );
        })}
      </section>

      {finished && <Result test={test} picked={picked} saved={saved} onRetake={retake} resultRef={resultRef} />}
    </main>
  );
}

export default function Test() {
  const { id } = useParams();
  return <TestBody key={id} id={id} />;
}
