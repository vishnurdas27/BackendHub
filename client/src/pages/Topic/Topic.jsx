import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import HtmlContent from '../../components/HtmlContent/HtmlContent';
import VizPlayer from '../../components/VizPlayer/VizPlayer';
import Quiz from '../../components/Quiz/Quiz';
import MyNotes from '../../components/MyNotes/MyNotes';
import InterviewQuestions from '../../components/InterviewQuestions/InterviewQuestions';
import TopicSidebar from '../../components/TopicSidebar/TopicSidebar';
import Toc, { TocList } from '../../components/Toc/Toc';
import { useActiveHeading } from '../../utils/useActiveHeading';
import { sectionStyle } from '../../utils/helpers';
import { useSignInPath } from '../../utils/useSignInPath';
import './Topic.css';

// Topic bodies are large, so each is fetched when first opened and kept for
// the rest of the visit.
const cache = new Map();

function useTopic(slug) {
  const [state, setState] = useState(() => ({ slug, topic: cache.get(slug) || null, error: '' }));

  useEffect(() => {
    if (cache.has(slug)) return undefined;
    let cancelled = false;
    api.get(`/content/topics/${slug}`)
      .then(({ data }) => {
        cache.set(slug, data);
        if (!cancelled) setState({ slug, topic: data, error: '' });
      })
      .catch((err) => {
        if (cancelled) return;
        const message = err.response?.status === 404 ? 'notfound' : errorMessage(err, "Couldn't load this topic.");
        setState({ slug, topic: null, error: message });
      });
    return () => { cancelled = true; };
  }, [slug]);

  if (cache.has(slug)) return { topic: cache.get(slug), error: '' };
  return state.slug === slug ? state : { topic: null, error: '' };
}

function TopicChips({ label, slugs }) {
  const { topicsBySlug, sectionsById } = useContent();
  const { isStudied } = useProgress();
  const topics = slugs.map((s) => topicsBySlug.get(s)).filter(Boolean);
  if (!topics.length) return null;
  return (
    <div className="prereq">
      <span className="lab">{label}</span>
      <div className="chips">
        {topics.map((t) => (
          <Link key={t.slug} to={`/topics/${t.slug}`} className={`chip${isStudied(t.slug) ? ' is-done' : ''}`} style={sectionStyle(sectionsById.get(t.section))}>
            <span className="tick" />{t.title}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Topic() {
  const { slug } = useParams();
  const { hash } = useLocation();
  const { hub, sectionsById, topicsBySection, loading: hubLoading } = useContent();
  const { user, canSignIn } = useAuth();
  const signInPath = useSignInPath();
  const { isStudied, updateTopic, setLastTopic } = useProgress();
  const { topic, error } = useTopic(slug);

  const tocItems = useMemo(() => {
    if (!topic) return [];
    return [
      topic.viz && { id: 'viz', title: 'See it in motion' },
      ...topic.toc,
      topic.realWorld && { id: 'real-world', title: 'In the real world' },
      topic.interview.length && { id: 'interview', title: 'Interview questions' },
      topic.project && { id: 'project', title: 'Practice project' },
      topic.quiz.length && { id: 'quiz', title: 'Check yourself' },
      { id: 'my-notes', title: 'Flashcards & my notes' },
    ].filter(Boolean);
  }, [topic]);
  const tocIds = useMemo(() => tocItems.map((i) => i.id), [tocItems]);
  const active = useActiveHeading(tocIds);

  useEffect(() => {
    if (topic) document.title = `${topic.title} · Backend Hub`;
    return () => { document.title = 'Backend Hub'; };
  }, [topic]);

  // A new topic starts at the top, or at the #section in the address.
  useEffect(() => {
    if (!topic) return;
    const target = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    // Only when the topic changes, not on every in-page #link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic]);

  useEffect(() => {
    if (topic && user) setLastTopic(topic.slug);
  }, [topic, user, setLastTopic]);

  if (error === 'notfound') {
    return (
      <main className="page-state">
        <h1>Topic not found</h1>
        <p>There's no topic at this address. It may have been renamed.</p>
        <Link className="btn primary" to="/">See all topics</Link>
      </main>
    );
  }
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't load this topic</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button>
      </main>
    );
  }
  if (!topic || hubLoading || !hub) {
    return (
      <div className="layout wrap">
        <div className="skeleton side-skel" />
        <main className="main"><div className="skeleton" style={{ height: 48, width: '60%' }} /><div className="skeleton" style={{ height: 300, marginTop: 20 }} /></main>
      </div>
    );
  }

  const section = sectionsById.get(topic.section);
  const siblings = topicsBySection.get(topic.section) || [];
  const position = siblings.findIndex((t) => t.slug === topic.slug) + 1;
  const studied = isStudied(topic.slug);
  const test = hub.tests.find((t) => t.id === topic.section);

  const toggleStudied = () => {
    // Marking a topic studied also puts its flashcards in the review deck.
    updateTopic(topic.slug, studied ? { studied: false } : { studied: true, inDeck: true });
  };

  return (
    <div className="layout wrap" style={sectionStyle(section)}>
      <TopicSidebar currentSlug={topic.slug} currentSection={topic.section} />

      <main className="main" id="top">
        <nav className="crumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link><span>/</span>
          <Link to={`/#sec-${section.id}`} className="sec-pill">{section.id} · {section.name}</Link><span>/</span>
          <span>Topic {position} of {siblings.length}</span>
        </nav>
        <h1 className="title">{topic.title}</h1>
        <p className="desc">{topic.summary}</p>
        <div className="meta">
          {topic.readMinutes && <span><b>{topic.readMinutes}</b> min read</span>}
          <span><b>{topic.toc.length}</b> sections</span>
          <span><b>{topic.cards.length}</b> flashcards</span>
          {topic.interview.length > 0 && <span><b>{topic.interview.length}</b> interview questions</span>}
          {studied && <span className="studied-tag">✓ Studied</span>}
        </div>
        <TopicChips label="Builds on" slugs={topic.buildsOn} />

        {topic.lesson && (
          <div className="lesson-banner">
            <p><b>Interactive lesson available</b>{topic.lesson.text || 'Diagrams, a live playground and demos for this topic.'}</p>
            <Link to={topic.lesson.href}>Open the lesson</Link>
          </div>
        )}

        {topic.primer && (
          <section className="primer" aria-label="Beginner primer">
            <div className="primer-h"><span>Start here · the 2-minute version</span></div>
            <HtmlContent className="primer-b" html={topic.primer} />
          </section>
        )}

        {topic.viz && <VizPlayer key={topic.slug} scene={topic.viz} />}

        <details className="toc-inline">
          <summary>On this page ({tocItems.length})</summary>
          <TocList items={tocItems} active={active} />
        </details>

        <HtmlContent as="article" className="notes" html={topic.notes} />

        {topic.realWorld && (
          <section className="extra" id="real-world">
            <h2>In the real world</h2>
            <HtmlContent html={topic.realWorld} />
          </section>
        )}

        <InterviewQuestions key={`iq-${topic.slug}`} title={topic.title} questions={topic.interview} />

        {topic.project && (
          <section className="extra" id="project">
            <h2>Practice project</h2>
            <article className="proj">
              <div className="proj-h">
                <div>
                  <div className="lab">{topic.project.label}</div>
                  <h3>{topic.project.title}</h3>
                  <p className="stack">{topic.project.stack}</p>
                </div>
                <div className="proj-p"><b>{topic.project.steps}</b> steps</div>
              </div>
              <p>{topic.project.summary}</p>
              <Link className="btn-s solid" to={`/projects#proj-${topic.project.key}`}>Open the project checklist →</Link>
            </article>
          </section>
        )}

        <Quiz key={`quiz-${topic.slug}`} slug={topic.slug} questions={topic.quiz} />

        <MyNotes slug={topic.slug} title={topic.title} cards={topic.cards} />

        <div className="finish">
          {user ? (
            <>
              <p>Finished reading? Marking it also adds this topic's flashcards to your review deck.</p>
              <button className="btn-done" type="button" aria-pressed={studied} onClick={toggleStudied}>
                {studied ? '✓ Studied' : 'Mark as studied'}
              </button>
            </>
          ) : (
            <>
              <p>Sign in to mark topics studied, keep quiz scores and build your review deck, on every device.</p>
              {canSignIn && <Link className="btn-done" to={signInPath}>Sign in with Google</Link>}
            </>
          )}
        </div>

        <nav className="pager" aria-label="Previous and next topic">
          {topic.prev && (
            <Link to={`/topics/${topic.prev.slug}`}><div className="dir">← Previous</div><div className="nm">{topic.prev.title}</div></Link>
          )}
          {topic.next && (
            <Link className="next" to={`/topics/${topic.next.slug}`}><div className="dir">Next →</div><div className="nm">{topic.next.title}</div></Link>
          )}
        </nav>

        <TopicChips label="Related topics" slugs={topic.related} />
        {test && (
          <p className="related">
            Ready to test yourself? <Link to={`/tests/${test.id}`}>Take the {section.name} section test</Link>.
          </p>
        )}
        <p className="credit">
          Notes from <a href="https://github.com/djeada/Backend-Engineers-Guide" target="_blank" rel="noopener noreferrer">Backend Engineer's Guide</a> by
          Adam Djellouli (MIT). Primer, quiz, flashcards, interview questions, case studies and project added for study.
        </p>
      </main>

      <Toc items={tocItems} active={active} />
    </div>
  );
}
