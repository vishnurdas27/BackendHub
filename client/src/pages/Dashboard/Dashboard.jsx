import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { localDay, percent, plural, sectionStyle } from '../../utils/helpers';
import { useReviewDue } from '../../utils/review';
import { useInterview } from '../../utils/interview';
import { useLab } from '../../utils/lab';
import { usePractice } from '../../utils/practice';
import { useSignInPath } from '../../utils/useSignInPath';
import './Dashboard.css';

// A quiz below this share of right answers flags its topic for another look.
const WEAK_QUIZ = 0.67;
const WEEKS = 16;
const LOOK_LIMIT = 8;

const quizShare = (t) => (t?.quizBest != null && t.quizTotal ? t.quizBest / t.quizTotal : null);

// ---------- activity calendar ----------

// Columns of 7 days (Sunday first), from WEEKS weeks back to this week. Days
// after today are null.
function calendarWeeks(today) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - WEEKS * 7 - today.getDay());
  return Array.from({ length: WEEKS + 1 }, (_, w) => Array.from({ length: 7 }, (__, d) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
    return date > today ? null : date;
  }));
}

const level = (n) => (n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 11 ? 3 : 4);
const monthName = (d) => d.toLocaleDateString(undefined, { month: 'short' });

// A month's name over the week its 1st falls in. The first week names its
// month too, unless another month starts within two weeks (the names would
// overlap).
function monthLabels(weeks) {
  const labels = weeks.map((week) => {
    const first = week.find((d) => d && d.getDate() === 1);
    return first ? monthName(first) : '';
  });
  if (!labels[0] && !labels[1] && !labels[2]) labels[0] = monthName(weeks[0][0]);
  return labels;
}

function ActivityCalendar({ activity, streak, today }) {
  const weeks = useMemo(() => calendarWeeks(today), [today]);
  const labels = monthLabels(weeks);
  const todayKey = localDay(today);
  const active = weeks.flat().filter((d) => d && activity[localDay(d)]).length;

  return (
    <section className="db-card db-cal" aria-labelledby="db-cal-h">
      <div className="db-card-h">
        <h2 id="db-cal-h">Study calendar</h2>
        <p>
          {active ? <><b>{plural(active, 'day')}</b> with study in the last {WEEKS} weeks</> : `No study days in the last ${WEEKS} weeks yet`}
          {streak > 0 && <>, and a <b>{plural(streak, 'day')}</b> streak now</>}.
        </p>
      </div>
      <div className="cal-scroll">
        <div className="cal" role="img" aria-label={`Study activity over the last ${WEEKS} weeks: ${plural(active, 'day')} with study.`}>
          {weeks.map((week, w) => (
            <div className="cal-wk" key={localDay(week[0])}>
              <span className="cal-m" aria-hidden="true">{labels[w]}</span>
              {week.map((d, i) => {
                if (!d) return <i key={i} className="cal-x" />;
                const key = localDay(d);
                const n = activity[key] || 0;
                const when = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
                return <i key={i} className={`l${level(n)}${key === todayKey ? ' is-today' : ''}`} title={`${when}: ${n ? plural(n, 'study action') : 'no study'}`} />;
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="cal-key" aria-hidden="true">
        Less <i className="l0" /><i className="l1" /><i className="l2" /><i className="l3" /><i className="l4" /> More
      </div>
    </section>
  );
}

// ---------- what to do next ----------

function UpNext({ due, deckSize, lastTopic, phase, phaseIndex, phaseCount, phaseDone, phaseLabsDone }) {
  return (
    <section className="db-card db-next" aria-labelledby="db-next-h">
      <h2 id="db-next-h" className="visually-hidden">Up next</h2>
      <div className="nx-row nx-review">
        <div>
          <span className="nx-k">Flashcards</span>
          {due > 0
            ? <p><b>{plural(due, 'card')}</b> to review today.</p>
            : deckSize > 0
              ? <p>Nothing due. You're caught up for today.</p>
              : <p>Your review deck is empty. Topics you mark studied join it.</p>}
        </div>
        <Link className={`btn${due > 0 ? ' primary' : ' ghost'}`} to="/review">{due > 0 ? 'Start review' : 'Open review'}</Link>
      </div>
      {lastTopic && (
        <div className="nx-row">
          <div>
            <span className="nx-k">Pick up where you left off</span>
            <p><Link to={`/topics/${lastTopic.slug}`}>{lastTopic.title}</Link></p>
          </div>
        </div>
      )}
      <div className="nx-row">
        <div>
          <span className="nx-k">Roadmap, phase {phaseIndex + 1} of {phaseCount}</span>
          <p>
            <Link to="/roadmap">{phase.title}</Link>: {phaseDone} of {phase.core.length} core topics studied
            {phase.labs.length > 0 && `, ${phaseLabsDone} of ${phase.labs.length} lab exercises passed`}.
          </p>
        </div>
      </div>
    </section>
  );
}

// ---------- headline numbers ----------

function Facts({ items }) {
  return (
    <dl className="facts">
      {items.map((f) => (
        <div key={f.label} className="fact">
          <dt>{f.label}</dt>
          <dd><b>{f.value}</b>{f.unit && <small>{f.unit}</small>}</dd>
          <dd className="fact-sub">{f.sub}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---------- progress by section: one block per topic ----------

function SectionShelf({ sections, topicsBySection, topics, tests }) {
  return (
    <section className="db-card" aria-labelledby="db-sec-h">
      <div className="db-card-h">
        <h2 id="db-sec-h">Progress by section</h2>
        <p className="shelf-key" aria-hidden="true">
          <span><i className="seg is-done" /> studied</span>
          <span><i className="seg is-tried" /> quiz taken</span>
          <span><i className="seg is-weak" /> quiz under {Math.round(WEAK_QUIZ * 100)}%</span>
          <span><i className="seg" /> not yet</span>
        </p>
      </div>
      <ol className="shelf">
        {sections.map((s) => {
          const list = topicsBySection.get(s.id) || [];
          const studied = list.filter((t) => topics[t.slug]?.studied).length;
          const quizzed = list.map((t) => quizShare(topics[t.slug])).filter((q) => q !== null);
          const avg = quizzed.length ? Math.round((quizzed.reduce((a, q) => a + q, 0) / quizzed.length) * 100) : null;
          const mastered = list.reduce((n, t) => n + (topics[t.slug]?.cardsMastered || 0), 0);
          return (
            <li key={s.id} className="sh" style={sectionStyle(s)}>
              <div className="sh-name">
                <span className="sh-no">{s.id}</span>
                <Link to={`/topics#sec-${s.id}`}>{s.name}</Link>
              </div>
              <div className="sh-segs">
                {list.map((t) => {
                  const p = topics[t.slug];
                  const q = quizShare(p);
                  const state = q !== null && q < WEAK_QUIZ ? 'is-weak' : p?.studied ? 'is-done' : q !== null ? 'is-tried' : '';
                  const words = [
                    p?.studied ? 'studied' : 'not studied',
                    q !== null ? `quiz ${p.quizBest}/${p.quizTotal}` : null,
                  ].filter(Boolean).join(', ');
                  return <Link key={t.slug} to={`/topics/${t.slug}`} className={`seg ${state}`} aria-label={`${t.title}: ${words}`} title={`${t.title}: ${words}`} />;
                })}
              </div>
              <p className="sh-meta">
                {studied} of {list.length} studied
                {avg !== null && <>, quiz average {avg}%</>}
                {mastered > 0 && <>, {plural(mastered, 'card')} mastered</>}
                {tests[s.id] && <>, <Link to={`/tests/${s.id}`}>test best {tests[s.id].best}/{tests[s.id].total}</Link></>}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------- what needs another look ----------

function weakSpots(hubTopics, topics) {
  const low = [];
  const missed = [];
  const untested = [];
  for (const t of hubTopics) {
    const p = topics[t.slug];
    if (!p) continue;
    const q = quizShare(p);
    if (q !== null && q < WEAK_QUIZ) {
      low.push({ t, why: `Best quiz score ${p.quizBest}/${p.quizTotal}`, to: `/topics/${t.slug}#quiz`, act: 'Retake the quiz' });
    } else if (p.cardsMissed > 0) {
      missed.push({ t, why: `${plural(p.cardsMissed, 'card')} missed last time`, to: `/review?topic=${t.slug}`, act: 'Practise the cards' });
    } else if (p.studied && q === null) {
      untested.push({ t, why: 'Studied, quiz not taken yet', to: `/topics/${t.slug}#quiz`, act: 'Take the quiz' });
    }
  }
  return [...low, ...missed, ...untested];
}

function NeedsLook({ spots, sectionsById }) {
  return (
    <section className="db-card" aria-labelledby="db-look-h">
      <div className="db-card-h">
        <h2 id="db-look-h">Needs another look</h2>
        {spots.length > LOOK_LIMIT && <p>The first {LOOK_LIMIT} of {spots.length}, lowest quiz scores first.</p>}
      </div>
      {spots.length ? (
        <ul className="look">
          {spots.slice(0, LOOK_LIMIT).map(({ t, why, to, act }) => (
            <li key={t.slug} style={sectionStyle(sectionsById.get(t.section))}>
              <div>
                <Link className="look-t" to={`/topics/${t.slug}`}>{t.title}</Link>
                <span>{why}</span>
              </div>
              <Link className="look-a" to={to}>{act}</Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="db-empty">
          Nothing flagged. Topics show up here when a quiz score is under {Math.round(WEAK_QUIZ * 100)}%, when you miss
          their flashcards, or when you've studied them without taking the quiz.
        </p>
      )}
    </section>
  );
}

function MissedCards({ stats, topicsBySlug, sectionsById }) {
  return (
    <section className="db-card" aria-labelledby="db-miss-h">
      <div className="db-card-h">
        <h2 id="db-miss-h">Cards you keep forgetting</h2>
      </div>
      {stats.status === 'loading' && <div className="skeleton db-skel-s" />}
      {stats.status === 'error' && <p className="db-empty">Couldn't load your missed cards. Reload the page to try again.</p>}
      {stats.status === 'ready' && (stats.data.hardCards.length ? (
        <ul className="missed">
          {stats.data.hardCards.map((c) => {
            const t = topicsBySlug.get(c.slug);
            return (
              <li key={c.id} style={sectionStyle(sectionsById.get(t?.section))}>
                <div className="missed-q" dangerouslySetInnerHTML={{ __html: c.front }} />
                <div className="missed-m">
                  <span>{t?.title}, missed {c.lapses === 1 ? 'once' : `${c.lapses} times`}</span>
                  <Link to={`/review?topic=${c.slug}`}>Practise {t?.title}</Link>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="db-empty">None yet. A card you get wrong after learning it shows up here until you know it well.</p>
      ))}
    </section>
  );
}

// ---------- the page ----------

// Interview questions you can answer, section tests taken, project steps done.
function PracticeCard({ hub, practice }) {
  const { answers, loaded } = useInterview();
  const lab = useLab();
  const passed = hub.lab.exercises.filter((x) => lab.results[x.id]?.passed).length;
  const questions = Object.values(hub.interviewCounts).reduce((a, b) => a + b, 0);
  const ready = Object.values(answers).filter((a) => a.confident).length;
  const taken = hub.tests.filter((t) => practice.tests[t.id]).length;
  const steps = hub.projects.reduce((n, p) => n + p.steps, 0);
  const rows = [
    { to: '/interview', label: 'Interview questions you can answer', done: ready, total: questions, ok: loaded },
    { to: '/tests', label: 'Section tests taken', done: taken, total: hub.tests.length, ok: practice.loaded },
    { to: '/projects', label: 'Project steps done', done: practice.steps.length, total: steps, ok: practice.loaded },
    { to: '/lab', label: 'API Lab exercises passed', done: passed, total: hub.lab.exercises.length, ok: lab.loaded },
  ];
  return (
    <section className="db-card" aria-labelledby="db-pr-h">
      <div className="db-card-h">
        <h2 id="db-pr-h">Practice</h2>
        <p><Link to="/practice">Open practice</Link></p>
      </div>
      <ul className="db-pr">
        {rows.map((r) => (
          <li key={r.to}>
            <Link to={r.to}>{r.label}</Link>
            <span>{r.ok ? <><b>{r.done}</b> of {r.total}</> : '…'}</span>
            <div className="db-pr-bar" aria-hidden="true"><i style={{ width: `${r.ok ? percent(r.done, r.total) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DashboardBody() {
  const { hub, topicsBySlug, topicsBySection, sectionsById } = useContent();
  const { progress, studiedCount, isStudied } = useProgress();
  const due = useReviewDue() || 0;
  const practice = usePractice();
  const lab = useLab();
  const [today] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [stats, setStats] = useState({ status: 'loading', data: null });

  useEffect(() => {
    let cancelled = false;
    api.get('/review/stats')
      .then(({ data }) => { if (!cancelled) setStats({ status: 'ready', data }); })
      .catch(() => { if (!cancelled) setStats({ status: 'error', data: null }); });
    return () => { cancelled = true; };
  }, []);

  const { topics, activity, streak, lastSlug } = progress;
  const total = hub.topics.length;
  const all = Object.values(topics);
  const quizzes = all.map(quizShare).filter((q) => q !== null);
  const quizAvg = quizzes.length ? Math.round((quizzes.reduce((a, q) => a + q, 0) / quizzes.length) * 100) : null;
  const seen = all.reduce((n, t) => n + (t.cardsSeen || 0), 0);
  const mastered = all.reduce((n, t) => n + (t.cardsMastered || 0), 0);
  const deckSize = all.filter((t) => t.inDeck).length;
  const activeDays = Object.keys(activity).length;

  // The phase to work on, as the roadmap counts it: core topics studied and
  // API Lab exercises passed.
  const labPassed = (id) => Boolean(lab.results[id]?.passed);
  const phaseIndex = Math.max(0, hub.roadmap.findIndex((p) => p.core.some((slug) => !isStudied(slug)) || p.labs.some((id) => !labPassed(id))));
  const phase = hub.roadmap[phaseIndex];

  const facts = [
    { label: 'Topics studied', value: studiedCount, unit: `/${total}`, sub: `${percent(studiedCount, total)}% of the hub` },
    { label: 'Quiz average', value: quizAvg ?? '–', unit: quizAvg !== null ? '%' : '', sub: quizzes.length ? `best scores from ${plural(quizzes.length, 'quiz', 'quizzes')}` : 'No quizzes taken yet' },
    { label: 'Study streak', value: streak, unit: streak === 1 ? ' day' : ' days', sub: `${plural(activeDays, 'day')} of study in all` },
    { label: 'Cards mastered', value: mastered, sub: seen ? `of ${plural(seen, 'card')} seen` : 'No cards reviewed yet' },
    {
      label: 'Flashcard answers',
      value: stats.status === 'ready' ? stats.data.answered.toLocaleString() : '…',
      sub: stats.status === 'error' ? "Couldn't load" : 'given in all',
    },
  ];

  return (
    <>
      <Facts items={facts} />
      <div className="db-top">
        <UpNext
          due={due}
          deckSize={deckSize}
          lastTopic={lastSlug ? topicsBySlug.get(lastSlug) : null}
          phase={phase}
          phaseIndex={phaseIndex}
          phaseCount={hub.roadmap.length}
          phaseDone={phase.core.filter((slug) => isStudied(slug)).length}
          phaseLabsDone={phase.labs.filter(labPassed).length}
        />
        <ActivityCalendar activity={activity} streak={streak} today={today} />
      </div>
      <div className="db-grid">
        <SectionShelf sections={hub.sections} topicsBySection={topicsBySection} topics={topics} tests={practice.tests} />
        <div className="db-side">
          <PracticeCard hub={hub} practice={practice} />
          <NeedsLook spots={weakSpots(hub.topics, topics)} sectionsById={sectionsById} />
          <MissedCards stats={stats} topicsBySlug={topicsBySlug} sectionsById={sectionsById} />
        </div>
      </div>
      <p className="db-import">Studied on the original Backend Hub? <Link to="/import">Bring your progress over</Link>.</p>
    </>
  );
}

export default function Dashboard() {
  const { loading, error, reload } = useContent();
  const { user, canSignIn, authLoading } = useAuth();
  const { loaded, error: progressError } = useProgress();
  const signInPath = useSignInPath();

  useEffect(() => {
    document.title = 'Dashboard · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  let body;
  if (error) {
    body = (
      <div className="db-card db-state">
        <h2>Couldn't load the dashboard</h2>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={reload}>Try again</button>
      </div>
    );
  } else if (loading || authLoading || (user && !loaded && !progressError)) {
    body = <div className="skeleton db-skel" />;
  } else if (!user) {
    body = (
      <div className="db-card db-state">
        <h2>Sign in to see your dashboard</h2>
        <p>
          It's built from the progress saved to your account: topics studied in each section, quiz scores, your
          study calendar, and the topics and flashcards that need another look.
        </p>
        {canSignIn && <Link className="btn primary" to={signInPath}>Sign in with Google</Link>}
      </div>
    );
  } else if (!loaded) {
    body = (
      <div className="db-card db-state">
        <h2>Couldn't load your progress</h2>
        <p>{progressError}</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  } else {
    body = <DashboardBody />;
  }

  return (
    <main className="db wrap">
      <header className="db-head">
        <h1>Your dashboard</h1>
        <p className="lede">Where you are, what's due, and what deserves another look.</p>
      </header>
      {body}
    </main>
  );
}
