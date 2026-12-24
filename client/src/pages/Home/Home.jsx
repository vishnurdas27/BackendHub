import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import Roadmap from '../../components/Roadmap/Roadmap';
import { percent, sectionStyle } from '../../utils/helpers';
import { useSignInPath } from '../../utils/useSignInPath';
import './Home.css';

export default function Home() {
  const { hub, loading, error, reload, topicsBySlug, topicsBySection } = useContent();
  const { user, canSignIn } = useAuth();
  const signInPath = useSignInPath();
  const { progress, studiedCount, isStudied } = useProgress();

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
  const hours = Math.round(hub.topics.reduce((sum, t) => sum + t.readMinutes, 0) / 60);
  const cards = hub.topics.reduce((sum, t) => sum + t.cardCount, 0);
  const pct = percent(studiedCount, total);
  const deckCount = Object.values(progress.topics).filter((t) => t.inDeck).length;
  const last = progress.lastSlug && topicsBySlug.get(progress.lastSlug);
  const firstTopic = hub.topics[0];

  return (
    <main className="home wrap">
      <section className="hero">
        <div>
          <div className="eyebrow">Your backend engineering learning hub</div>
          <h1>Learn the backend, <em>one topic at a time.</em></h1>
          <p className="lede">
            {total} topics in {hub.sections.length} sections, from how APIs talk to how distributed systems agree.
            Every topic opens with a plain-English primer and an animated walkthrough, keeps the full notes,
            and ends with a quiz and flashcards.
          </p>
          <div className="cta">
            {last
              ? <Link className="btn primary" to={`/topics/${last.slug}`}>Continue: {last.title}</Link>
              : <Link className="btn primary" to={`/topics/${firstTopic.slug}`}>Start with API protocols</Link>}
            <a className="btn ghost" href="#roadmap">See your roadmap</a>
          </div>
        </div>
        <div className="stats">
          <div><b>{total}</b><span>topics</span></div>
          <div><b>{hours}h</b><span>of reading</span></div>
          <div><b>{cards}</b><span>flashcards</span></div>
          <div><b>{hub.lab.exercises.length}</b><span>API Lab exercises</span></div>
          <div className="overall">
            <span><b className="inline">{studiedCount}</b> of {total} studied · <b className="inline">{pct}</b>%</span>
            <div className="bar"><i style={{ width: `${pct}%` }} /></div>
          </div>
        </div>
      </section>

      <nav className="jump" aria-label="On this page">
        <a href="#roadmap">Roadmap</a><a href="#lab">API Lab</a><a href="#tools">Study tools</a>
        <a href="#lessons">Lessons</a><a href="#path">All topics</a><a href="#more">More practice</a>
      </nav>

      <section className="today" aria-label="Today">
        <Link className="today-c" to="/review">
          <span className="lab">In your review deck</span><b>{deckCount}</b><span>topics' flashcards</span>
        </Link>
        <Link className="today-c" to="/dashboard">
          <span className="lab">Study streak</span><b>{progress.streak}</b><span>{progress.streak === 1 ? 'day' : 'days in a row'}</span>
        </Link>
        <a className="today-c" href="#path">
          <span className="lab">Topics studied</span><b>{studiedCount}<small>/{total}</small></b><span>marked studied</span>
        </a>
        {user ? (
          <div className="today-c sync-c">
            <span className="lab">Your progress</span><b>Saved to your account</b><span>Signed in as {user.email}</span>
          </div>
        ) : (
          <div className="today-c sync-c">
            <span className="lab">Your progress</span>
            <b>Not saved yet</b>
            {canSignIn
              ? <span><Link className="lnk-btn" to={signInPath}>Sign in with Google</Link> to save it on every device.</span>
              : <span>Sign-in is not set up on this copy yet.</span>}
          </div>
        )}
      </section>

      <section className="rm" id="roadmap" aria-labelledby="rm-h">
        <h2 className="h-sec" id="rm-h">Your roadmap</h2>
        <p className="h-sub">
          Eight phases from your first Express route to interview-ready. Each phase pairs reading with building
          in the API Lab, then a check. Progress counts the core topics you mark studied; “go deeper” topics are optional.
        </p>
        <Roadmap />
      </section>

      <section className="labband" id="lab" aria-label="API Lab">
        <div>
          <div className="eyebrow">Hands-on · API Lab</div>
          <h2>Write real APIs and watch them run.</h2>
          <p>
            {hub.lab.exercises.length} Express + PostgreSQL exercises that run in your browser, from your first route
            to machine-coding rounds reported from Razorpay, Swiggy, Flipkart, PhonePe, Zomato, Uber, Stripe and
            Atlassian. Send requests, see the SQL each one runs, and pass the tests.
          </p>
          <div className="cta">
            <Link className="btn primary" to={`/lab/${hub.lab.exercises[0].id}`}>Start exercise 1</Link>
            <Link className="btn ghost" to="/lab">All {hub.lab.exercises.length} exercises</Link>
          </div>
        </div>
        <div className="labband-c" aria-hidden="true">
          <div className="lbc-h"><span>app.js</span><i /></div>
          <pre className="lbc-code">
            <b>app</b>.get(<s>'/products/:id'</s>, <b>async</b> (req, res) =&gt; {'{'}{'\n'}
            {'  '}<b>const</b> {'{'} rows {'}'} = <b>await</b> db.query({'\n'}
            {'    '}<s>'SELECT * FROM products WHERE id = $1'</s>,{'\n'}
            {'    '}[req.params.id]);{'\n'}
            {'  '}<b>if</b> (!rows[0]) <b>return</b> res.status(<u>404</u>).json(…);{'\n'}
            {'  '}res.json(rows[0]);{'\n'}
            {'}'});
          </pre>
          <div className="lbc-r"><span className="lbc-st">200 OK</span><code>GET /products/3</code><span>4 ms · 1 SQL query</span></div>
        </div>
      </section>

      <h2 className="h-sec" id="tools">Study tools</h2>
      <p className="h-sub">Practice what you read. Each tool works across all {total} topics.</p>
      <div className="tools">
        {hub.tools.map((t) => (
          <Link key={t.href} className="tool" to={t.href}><b>{t.title}</b><p>{t.text}</p></Link>
        ))}
      </div>

      <h2 className="h-sec" id="lessons">Interactive lessons</h2>
      <p className="h-sub">Every topic now has a hands-on lesson with simulations you can click: {hub.allLessons.length} in all. Start with these eight, or <Link to="/lessons">browse them by section</Link>.</p>
      <div className="lessons">
        {hub.lessons.map((l) => (
          <Link key={l.href} className="lesson" to={l.href}>
            <span className="k">{l.kicker}</span>
            <b>{l.title}</b>
            <p>{l.text}</p>
            <span className="go">Open lesson →</span>
            <svg viewBox="0 0 100 100" fill="none" stroke="#fff" strokeWidth="6" aria-hidden="true" dangerouslySetInnerHTML={{ __html: l.icon }} />
          </Link>
        ))}
      </div>
      <div className="cta"><Link className="btn ghost" to="/lessons">All {hub.allLessons.length} lessons →</Link></div>

      <h2 className="h-sec" id="path">All topics by section</h2>
      <p className="h-sub">Every topic, grouped into its ten sections. The roadmap above picks the order; use this as the full map. Each dot fills in as you mark topics studied.</p>
      <div className="path">
        {hub.sections.map((s) => {
          const topics = topicsBySection.get(s.id) || [];
          const done = topics.filter((t) => isStudied(t.slug)).length;
          const minutes = topics.reduce((sum, t) => sum + t.readMinutes, 0);
          const test = hub.tests.find((t) => t.id === s.id);
          return (
            <div className="station" id={`sec-${s.id}`} key={s.id} style={sectionStyle(s)}>
              <div className={`no${topics.length && done === topics.length ? ' full' : ''}`}>{s.id}</div>
              <div className="st-card">
                <div className="st-top">
                  <h3>{s.name}</h3>
                  <span className="st-meta">{topics.length} topics · ~{(minutes / 60).toFixed(1)} h · <b>{done}/{topics.length}</b> done</span>
                </div>
                <p>{s.blurb}</p>
                <div className="st-bar"><i style={{ width: `${percent(done, topics.length)}%` }} /></div>
                <div className="chips">
                  {topics.map((t) => (
                    <Link key={t.slug} to={`/topics/${t.slug}`} title={t.summary}
                      className={`chip${isStudied(t.slug) ? ' is-done' : ''}`}>
                      <span className="tick" />{t.title}
                    </Link>
                  ))}
                </div>
                {test && <Link className="st-test" to={`/tests/${test.id}`}>Take the section test ({test.questions} questions) →</Link>}
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="h-sec" id="more">More practice</h2>
      <div className="extras">
        <Link className="extra-card" to="/labs"><b>Hands-on labs</b><p>13 guided mini-projects: API reliability, caching, messaging, security, coordination and a Grafana alerting setup.</p></Link>
        <Link className="extra-card" to="/code"><b>Code examples</b><p>46 runnable scripts with their real output: LRU caches, circuit breakers, JWTs, vector clocks, consistent hashing and more.</p></Link>
      </div>
      <p className="credit">
        Notes from <a href="https://github.com/djeada/Backend-Engineers-Guide" target="_blank" rel="noopener noreferrer">Backend Engineer's Guide</a> by
        Adam Djellouli, MIT License. Primers, quizzes, flashcards, interview questions, projects, interactive lessons and this hub were added for study.
      </p>
    </main>
  );
}
