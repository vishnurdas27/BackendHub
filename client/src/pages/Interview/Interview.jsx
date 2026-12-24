import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useContent } from '../../context/ContentContext';
import InterviewQuestion from '../../components/InterviewQuestions/InterviewQuestion';
import { useInterview } from '../../utils/interview';
import { useSignInPath } from '../../utils/useSignInPath';
import { percent, sectionStyle } from '../../utils/helpers';
import '../Lessons/Lessons.css';
import '../../components/InterviewQuestions/InterviewQuestions.css';
import './Interview.css';

const LEVELS = ['Basic', 'Intermediate', 'Advanced'];

// The questions never change while the site is open: fetch them once.
let questionsPromise = null;
function loadQuestions() {
  if (!questionsPromise) {
    questionsPromise = api.get('/content/interview').then(({ data }) => data.questions);
    questionsPromise.catch(() => { questionsPromise = null; });
  }
  return questionsPromise;
}

function Readiness({ questions, answers }) {
  const ready = questions.filter((q) => answers[q.id]?.confident).length;
  const written = questions.filter((q) => answers[q.id]?.answer).length;
  return (
    <div className="iv-ready">
      <p><b>{ready}</b> of {questions.length} you can answer{written > 0 && <span>, {written} answers written</span>}</p>
      <div className="iv-bar" role="img" aria-label={`${ready} of ${questions.length} questions you can answer`}>
        <i style={{ width: `${percent(ready, questions.length)}%` }} />
      </div>
      <dl className="iv-levels">
        {LEVELS.map((level) => {
          const all = questions.filter((q) => q.level === level);
          return (
            <div key={level}>
              <dt>{level}</dt>
              <dd>{all.filter((q) => answers[q.id]?.confident).length} of {all.length}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export default function Interview() {
  const { hub, sectionsById, topicsBySlug } = useContent();
  const { answers, loaded, canSave, save } = useInterview();
  const signInPath = useSignInPath();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState({ questions: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  const section = params.get('section') || 'all';
  const topic = params.get('topic') || 'all';
  const level = params.get('level') || 'all';
  const todo = params.get('todo') === '1';

  useEffect(() => {
    document.title = 'Interview prep · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadQuestions()
      .then((questions) => { if (!cancelled) setState({ questions, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ questions: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const setFilter = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (!v || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const { questions } = state;
  const shown = useMemo(() => (questions || []).filter((q) => (
    (section === 'all' || q.section === section)
    && (topic === 'all' || q.slug === topic)
    && (level === 'all' || q.level.toLowerCase() === level)
    && !(todo && answers[q.id]?.confident)
  )), [questions, section, topic, level, todo, answers]);

  // Section -> topic -> questions, in reading order.
  const groups = useMemo(() => {
    const bySection = new Map();
    for (const q of shown) {
      if (!bySection.has(q.section)) bySection.set(q.section, new Map());
      const topics = bySection.get(q.section);
      if (!topics.has(q.slug)) topics.set(q.slug, []);
      topics.get(q.slug).push(q);
    }
    return [...bySection]
      .map(([id, topics]) => ({ section: sectionsById.get(id), topics: [...topics] }))
      .filter((g) => g.section);
  }, [shown, sectionsById]);

  const topicsInSection = (hub?.topics || []).filter((t) => section === 'all' || t.section === section);
  const filtered = section !== 'all' || topic !== 'all' || level !== 'all' || todo;

  let body;
  if (state.error) {
    body = (
      <div className="page-state">
        <h2>Couldn't load the questions</h2>
        <p>{state.error}</p>
        <button type="button" className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </div>
    );
  } else if (!questions || !hub) {
    body = <div className="skeleton" style={{ height: 420, marginTop: 24 }} />;
  } else if (!shown.length) {
    body = (
      <p className="lp-none">
        {todo && filtered ? 'You can answer every question here. ' : 'No questions match. '}
        <button type="button" className="lnk-btn" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Show all questions</button>
      </p>
    );
  } else {
    body = groups.map(({ section: s, topics }) => (
      <section key={s.id} className="lp-sec iv-sec" style={sectionStyle(s)} aria-labelledby={`iv-h-${s.id}`}>
        <div className="lp-sec-h">
          <span className="no">{s.id}</span>
          <div><h2 id={`iv-h-${s.id}`}>{s.name}</h2></div>
        </div>
        {topics.map(([slug, list]) => {
          const t = topicsBySlug.get(slug);
          const ready = list.filter((q) => answers[q.id]?.confident).length;
          return (
            <div key={slug} className="iv-topic">
              <h3>
                <Link to={`/topics/${slug}`}>{t?.title || slug}</Link>
                {loaded && ready > 0 && <span>{ready} of {list.length} you can answer</span>}
              </h3>
              {list.map((q) => (
                <InterviewQuestion key={`${q.id}-${loaded}`} q={q} saved={answers[q.id]} canSave={canSave} onSave={save} />
              ))}
            </div>
          );
        })}
      </section>
    ));
  }

  return (
    <main className="lp iv wrap">
      <header className="lp-head">
        <h1>Interview prep</h1>
        <p className="lede">
          {questions ? questions.length : 'All the'} interview questions from every topic, each with a model answer.
          Say or write your answer first, then compare, and tick the ones you could answer in an interview.
        </p>
        {canSave && loaded && questions && <Readiness questions={questions} answers={answers} />}
        {!canSave && (
          <p className="iv-signin"><Link to={signInPath}>Sign in with Google</Link> to keep your answers and see how many you can answer.</p>
        )}
      </header>

      <div className="iv-filters" role="group" aria-label="Filter questions">
        <label>
          <span>Section</span>
          <select value={section} onChange={(e) => setFilter({ section: e.target.value, topic: 'all' })}>
            <option value="all">All sections</option>
            {hub?.sections.map((s) => <option key={s.id} value={s.id}>{s.id} {s.name}</option>)}
          </select>
        </label>
        <label>
          <span>Topic</span>
          <select
            value={topic}
            onChange={(e) => {
              const t = topicsBySlug.get(e.target.value);
              setFilter({ topic: e.target.value, section: t ? t.section : section });
            }}
          >
            <option value="all">All topics</option>
            {topicsInSection.map((t) => <option key={t.slug} value={t.slug}>{t.title}</option>)}
          </select>
        </label>
        <div className="iv-seg" role="radiogroup" aria-label="Level">
          {['all', ...LEVELS.map((l) => l.toLowerCase())].map((l) => (
            <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setFilter({ level: l })}>
              {l === 'all' ? 'Any level' : l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
        {canSave && (
          <label className="iv-todo">
            <input type="checkbox" checked={todo} onChange={(e) => setFilter({ todo: e.target.checked ? '1' : '' })} />
            Hide the ones I can answer
          </label>
        )}
        {questions && <small aria-live="polite">{filtered ? `${shown.length} of ${questions.length} questions` : `${questions.length} questions`}</small>}
      </div>

      {body}
    </main>
  );
}
