import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { localDay, plural } from '../../utils/helpers';
import { useSignInPath } from '../../utils/useSignInPath';
import '../Dashboard/Dashboard.css';
import './Admin.css';

const REFRESH_MS = 30000;
const MIN = 60;
const HOUR = 60 * MIN;
const DAY_MS = 24 * 60 * 60 * 1000;

// 45 s -> "1 min", 200 min -> "3 h 20 min", 300 h -> "300 h".
function duration(seconds) {
  if (seconds < HOUR) return `${Math.round(seconds / MIN)} min`;
  const h = Math.floor(seconds / HOUR);
  const m = Math.round((seconds % HOUR) / MIN);
  return h >= 10 || m === 0 ? `${h} h` : `${h} h ${m} min`;
}

const count = (n) => n.toLocaleString();

function ago(date, now) {
  if (!date) return 'never';
  const s = Math.max(0, (now - new Date(date)) / 1000);
  if (s < 5 * MIN) return 'now';
  if (s < HOUR) return `${Math.round(s / MIN)} min ago`;
  if (s < 24 * HOUR) return `${Math.round(s / HOUR)} h ago`;
  const d = Math.round(s / (24 * HOUR));
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

const shortDay = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const longDay = (day) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

// A clean top for the axis whose half is a whole number too: 4, 6, 10, 20,
// 40, 60, 100, 200…
function niceMax(max) {
  if (max <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 10].map((m) => m * p).find((v) => v >= max);
}

// One measure per day, as columns. A single series, so no legend: the title
// says what it is. The peak gets the only value label; hovering shows any
// day; the table view below has them all. values set the heights (and the
// axis, through tick); label(i) is how day i's value reads.
function DailyColumns({ title, days, values, tick, label, showDates }) {
  const [hover, setHover] = useState(null);
  const top = niceMax(Math.max(...values));
  const peak = values.indexOf(Math.max(...values));
  return (
    <figure className="dc">
      <figcaption>{title}</figcaption>
      <div className="dc-plot">
        <div className="dc-axis" aria-hidden="true">
          <span style={{ bottom: '100%' }}>{tick(top)}</span>
          <span style={{ bottom: '50%' }}>{tick(top / 2)}</span>
          <span style={{ bottom: 0 }}>0</span>
        </div>
        <div className="dc-area" onPointerLeave={() => setHover(null)}>
          <i className="dc-grid" style={{ bottom: '100%' }} />
          <i className="dc-grid" style={{ bottom: '50%' }} />
          <i className="dc-grid is-base" style={{ bottom: 0 }} />
          {values.map((v, i) => (
            <div
              key={days[i]}
              className={`dc-col${hover === i ? ' is-on' : ''}`}
              onPointerEnter={() => setHover(i)}
            >
              {v > 0 && (
                <span className="dc-bar" style={{ height: `${(v / top) * 100}%` }}>
                  {i === peak && <b className="dc-peak">{label(i)}</b>}
                </span>
              )}
            </div>
          ))}
          {hover !== null && (
            <div className="dc-tip" style={{ left: `${((hover + 0.5) / values.length) * 100}%` }} role="status">
              <b>{label(hover)}</b>
              <span>{longDay(days[hover])}</span>
            </div>
          )}
        </div>
      </div>
      {showDates && (
        <div className="dc-dates" aria-hidden="true">
          <span>{shortDay(days[0])}</span>
          <span>{shortDay(days[Math.floor(days.length / 2)])}</span>
          <span>today</span>
        </div>
      )}
    </figure>
  );
}

function UsagePage({ usage, fetchedAt, refreshing }) {
  const { topicsBySlug } = useContent();
  const { users, active, time, answers, learning, days, people, topTopics, activeNowMinutes } = usage;
  const dayList = days.map((d) => d.day);
  // Time on the axis in whole hours, or minutes on a quiet month.
  const inHours = Math.max(...days.map((d) => d.seconds)) >= HOUR;
  const timeUnit = inHours ? HOUR : MIN;
  const answersTotal = Math.max(answers.total, days.reduce((n, d) => n + d.answers, 0));

  const facts = [
    { label: 'People signed up', value: count(users.total), sub: users.new7d ? `${users.new7d} new this week` : 'None new this week' },
    { label: 'On the site now', value: count(active.now), sub: `active in the last ${activeNowMinutes} minutes` },
    { label: 'Active today', value: count(active.today), sub: `${count(active.last7d)} this week, ${count(active.last30d)} this month` },
    { label: 'Time spent today', value: duration(time.today), sub: `${duration(time.last7d)} this week, ${duration(time.total)} in all` },
    { label: 'Flashcard answers today', value: count(answers.today), sub: `${count(answers.last7d)} this week, ${count(answersTotal)} in all` },
  ];

  return (
    <div className={refreshing ? 'ad is-refreshing' : 'ad'}>
      <dl className="facts">
        {facts.map((f) => (
          <div key={f.label} className="fact">
            <dt>{f.label}</dt>
            <dd><b>{f.value}</b></dd>
            <dd className="fact-sub">{f.sub}</dd>
          </div>
        ))}
      </dl>

      <section className="db-card ad-days" aria-labelledby="ad-days-h">
        <div className="db-card-h">
          <h2 id="ad-days-h">The last 30 days</h2>
          <p>Each person's own date. Hover a day for its number.</p>
        </div>
        <DailyColumns title="People active" days={dayList} values={days.map((d) => d.active)} tick={count} label={(i) => count(days[i].active)} />
        <DailyColumns
          title="Time spent"
          days={dayList}
          values={days.map((d) => d.seconds / timeUnit)}
          tick={(v) => `${v} ${inHours ? 'h' : 'min'}`}
          label={(i) => duration(days[i].seconds)}
        />
        <DailyColumns title="Flashcard answers" days={dayList} values={days.map((d) => d.answers)} tick={count} label={(i) => count(days[i].answers)} showDates />
        <details className="ad-table">
          <summary>Show the numbers as a table</summary>
          <div className="ad-scroll">
            <table>
              <thead>
                <tr><th scope="col">Day</th><th scope="col">Active</th><th scope="col">Time spent</th><th scope="col">Answers</th><th scope="col">Signed up</th></tr>
              </thead>
              <tbody>
                {[...days].reverse().map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{longDay(d.day)}</th>
                    <td>{d.active}</td><td>{duration(d.seconds)}</td><td>{d.answers}</td><td>{d.joined}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <div className="ad-grid">
        <section className="db-card" aria-labelledby="ad-people-h">
          <div className="db-card-h">
            <h2 id="ad-people-h">People</h2>
            <p>{users.total > people.length ? `The ${people.length} seen most recently` : 'Most recently seen first'}</p>
          </div>
          {people.length ? (
            <div className="ad-scroll">
              <table className="ad-people">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Last seen</th>
                    <th scope="col">Joined</th>
                    <th scope="col" className="num">Time, 7 days</th>
                    <th scope="col" className="num">Answers, 7 days</th>
                    <th scope="col" className="num">Topics studied</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => {
                    const seen = ago(p.lastSeenAt, fetchedAt);
                    return (
                      <tr key={p.id}>
                        <th scope="row">
                          <span className="ad-name">{p.name || p.email || 'No name'}</span>
                          {p.name && p.email && <span className="ad-mail">{p.email}</span>}
                        </th>
                        <td>{seen === 'now' ? <span className="ad-now">On the site</span> : seen}</td>
                        <td>{Math.round((fetchedAt - new Date(p.joinedAt)) / DAY_MS) < 1 ? 'today' : shortDay(localDay(new Date(p.joinedAt)))}</td>
                        <td className="num">{duration(p.seconds7d)}</td>
                        <td className="num">{count(p.answers7d)}</td>
                        <td className="num">{p.studied}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="db-empty">Nobody has signed up yet.</p>}
        </section>

        <div className="db-side">
          <section className="db-card" aria-labelledby="ad-learn-h">
            <div className="db-card-h"><h2 id="ad-learn-h">Learning, everyone together</h2></div>
            <dl className="ad-totals">
              <div><dt>Topics marked studied</dt><dd>{count(learning.topicsStudied)}</dd></div>
              <div><dt>Quizzes taken</dt><dd>{count(learning.quizzesTaken)}</dd></div>
              <div><dt>Flashcards started</dt><dd>{count(learning.cardsStarted)}</dd></div>
              <div><dt>Topics with notes</dt><dd>{count(learning.notes)}</dd></div>
              <div><dt>Interview answers written</dt><dd>{count(learning.interviewWritten ?? 0)}</dd></div>
              <div><dt>Interview questions marked "I can answer this"</dt><dd>{count(learning.interviewReady ?? 0)}</dd></div>
              <div><dt>Section tests finished</dt><dd>{count(learning.testsTaken ?? 0)}</dd></div>
              <div><dt>Project steps ticked off</dt><dd>{count(learning.projectSteps ?? 0)}</dd></div>
              <div><dt>API Lab exercises passed</dt><dd>{count(learning.labPassed ?? 0)}</dd></div>
            </dl>
          </section>
          <section className="db-card" aria-labelledby="ad-top-h">
            <div className="db-card-h"><h2 id="ad-top-h">Most studied topics</h2></div>
            {topTopics.length ? (
              <ol className="ad-top">
                {topTopics.map((t) => (
                  <li key={t.slug}>
                    <Link to={`/topics/${t.slug}`}>{topicsBySlug.get(t.slug)?.title || t.slug}</Link>
                    <span>{plural(t.studied, 'person', 'people')}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="db-empty">No topic has been marked studied yet.</p>}
          </section>
        </div>
      </div>
      <p className="ad-foot">
        Updated {new Date(fetchedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}, and every 30 seconds while this page is open.
        Time counts only while someone has the site in front of them and is using it.
      </p>
    </div>
  );
}

export default function Admin() {
  const { user, authLoading, canSignIn } = useAuth();
  const signInPath = useSignInPath();
  const [state, setState] = useState({ status: 'loading', usage: null, fetchedAt: 0, error: '', refreshing: false });

  const load = useCallback(() => {
    setState((s) => ({ ...s, refreshing: s.status === 'ready' }));
    return api.get('/admin/usage', { params: { today: localDay() } })
      .then(({ data }) => setState({ status: 'ready', usage: data, fetchedAt: Date.now(), error: '', refreshing: false }))
      .catch((err) => setState((s) => (
        s.status === 'ready' && err.response?.status !== 403
          ? { ...s, refreshing: false } // keep showing the last numbers
          : { status: err.response?.status === 403 ? 'forbidden' : 'error', usage: null, fetchedAt: 0, error: errorMessage(err), refreshing: false }
      )));
  }, []);

  useEffect(() => {
    document.title = 'Site usage · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let timer;
    let stopped = false;
    const run = () => load().finally(() => { if (!stopped) timer = setTimeout(run, REFRESH_MS); });
    timer = setTimeout(run, 0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [user, load]);

  let body;
  if (authLoading) body = <div className="skeleton db-skel" />;
  else if (!user) {
    body = (
      <div className="db-card db-state">
        <h2>Sign in first</h2>
        <p>This page is for the site's admin.</p>
        {canSignIn && <Link className="btn primary" to={signInPath}>Sign in with Google</Link>}
      </div>
    );
  } else if (state.status === 'loading') body = <div className="skeleton db-skel" />;
  else if (state.status === 'forbidden') {
    body = (
      <div className="db-card db-state">
        <h2>This page is for the site's admin</h2>
        <p>Your account doesn't have access to site usage. Your own progress is on your dashboard.</p>
        <Link className="btn primary" to="/dashboard">Open your dashboard</Link>
      </div>
    );
  } else if (state.status === 'error') {
    body = (
      <div className="db-card db-state">
        <h2>Couldn't load site usage</h2>
        <p>{state.error}</p>
        <button type="button" className="btn primary" onClick={load}>Try again</button>
      </div>
    );
  } else body = <UsagePage usage={state.usage} fetchedAt={state.fetchedAt} refreshing={state.refreshing} />;

  return (
    <main className="db wrap">
      <header className="db-head">
        <h1>Site usage</h1>
        <p className="lede">Who's using Backend Hub, for how long, and what they study.</p>
      </header>
      {body}
    </main>
  );
}
