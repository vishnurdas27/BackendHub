import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { useToast } from '../../context/ToastContext';
import { localDay, plural } from '../../utils/helpers';
import { formatWait } from '../../utils/review';
import { useSignInPath } from '../../utils/useSignInPath';
import ReviewCard from './ReviewCard';
import DeckList from './DeckList';
import './Review.css';

const ANSWERS = [
  { grade: 0, key: 'again', label: 'Again', kbd: '1' },
  { grade: 1, key: 'hard', label: 'Hard', kbd: '2' },
  { grade: 2, key: 'good', label: 'Good', kbd: '3', primary: true },
  { grade: 3, key: 'easy', label: 'Easy', kbd: '4' },
];

// Space shows the answer; 1-4 answer. Not while typing, and Space is left to
// a focused button, checkbox or <summary>, which use it themselves (a focused
// link doesn't, so Space still shows the answer after clicking "Practise").
function useCardKeys(active, flipped, onFlip, onAnswer) {
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target;
      if (/^(textarea|select)$/i.test(el.tagName) || el.isContentEditable || (el.tagName === 'INPUT' && el.type !== 'checkbox')) return;
      if (e.key === ' ' && !flipped && !el.closest('button, summary, input')) {
        e.preventDefault();
        onFlip();
      } else if (flipped && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        onAnswer(Number(e.key) - 1);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, flipped, onFlip, onAnswer]);
}

const fetchDay = () => api.get('/review', { params: { today: localDay() } }).then((res) => res.data);

// The day's review: due cards, then new ones. Answers are saved in the
// background so the next card shows at once; "Again" sends the card to the
// back of the pile. reloadSignal changes when the deck changes below; the
// day's cards load again, keeping the card on screen and the cards missed in
// this sitting, unless their topic just left the deck.
function DailyReview({ reloadSignal }) {
  const { hub, topicsBySlug, sectionsById } = useContent();
  const { progress, isStudied, updateTopic, recordReview } = useProgress();
  const { showToast } = useToast();
  const [session, setSession] = useState({ status: 'loading', data: null, error: '' });
  const [queue, setQueue] = useState([]);
  const [done, setDone] = useState(0);
  const [turn, setTurn] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // When each card answered since the cards loaded is next due (its latest
  // answer counts), for "the next card is due in…".
  const [answered, setAnswered] = useState({});
  // When that sum was last worked out.
  const [clock, setClock] = useState(0);
  const live = useRef({ queue: [], topics: {} });
  useEffect(() => { live.current = { queue, topics: progress.topics }; });

  // Puts a freshly loaded day's cards up. keep: carry on the same sitting.
  const show = useCallback((data, keep) => {
    let next = data.cards;
    if (keep) {
      // Cards missed in this sitting are due again in a few minutes, so the
      // server doesn't list them yet; they stay at the back of the pile.
      const { queue: old, topics } = live.current;
      const ids = new Set(data.cards.map((c) => c.id));
      const missed = old.filter((c) => !ids.has(c.id) && !c.isNew && topics[c.slug]?.inDeck);
      const current = old[0] && (ids.has(old[0].id) || missed.includes(old[0])) ? old[0] : null;
      next = [...(current ? [current] : []), ...data.cards.filter((c) => c.id !== current?.id), ...missed.filter((c) => c !== current)];
      if (!current) setFlipped(false);
    } else {
      setFlipped(false);
      setDone(0);
      setAnswered({});
    }
    setSession({ status: 'ready', data, error: '' });
    setQueue(next);
    setClock(Date.now());
  }, []);
  const fail = useCallback((err) => {
    setSession({ status: 'error', data: null, error: errorMessage(err, "Couldn't load today's cards.") });
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetchDay()
      .then((data) => { if (!cancelled) show(data, reloadSignal > 0); })
      .catch((err) => { if (!cancelled) fail(err); });
    return () => { cancelled = true; };
  }, [show, fail, reloadSignal]);

  const load = () => fetchDay().then((data) => show(data, false)).catch(fail);

  const card = queue[0];
  const answer = useCallback((grade) => {
    if (!card || !flipped) return;
    setFlipped(false);
    setTurn((n) => n + 1);
    setQueue((q) => (grade === 0 ? [...q.slice(1), { ...card, isNew: false }] : q.slice(1)));
    if (grade !== 0) setDone((d) => d + 1);
    api.post(`/review/cards/${encodeURIComponent(card.id)}`, { grade, today: localDay() })
      .then(({ data }) => {
        recordReview(data);
        setAnswered((a) => ({ ...a, [card.id]: new Date(data.card.dueAt) }));
        setClock(Date.now());
        if (grade === 0) setQueue((q) => q.map((c) => (c.id === card.id ? { ...c, wait: data.card.wait } : c)));
      })
      .catch((err) => {
        showToast(`Couldn't save that answer: ${errorMessage(err)}`);
        setQueue((q) => (q.some((c) => c.id === card.id) ? q : [...q, card]));
        if (grade !== 0) setDone((d) => Math.max(0, d - 1));
      });
  }, [card, flipped, recordReview, showToast]);
  const flip = useCallback(() => setFlipped(true), []);
  useCardKeys(Boolean(card), flipped, flip, answer);

  if (session.status === 'loading') return <div className="skeleton rv-skel" />;
  if (session.status === 'error') {
    return (
      <div className="rv-done">
        <h2>Couldn't load today's cards</h2>
        <p>{session.error}</p>
        <button type="button" className="btn primary" onClick={() => load()}>Try again</button>
      </div>
    );
  }

  const deckTopics = Object.entries(progress.topics).filter(([, t]) => t.inDeck).map(([slug]) => slug);
  const deckCards = deckTopics.reduce((n, slug) => n + (topicsBySlug.get(slug)?.cardCount || 0), 0);
  const mastered = deckTopics.reduce((n, slug) => n + (progress.topics[slug].cardsMastered || 0), 0);
  const dueLeft = queue.filter((c) => !c.isNew).length;
  const newLeft = queue.filter((c) => c.isNew).length;
  const { newToday = 0, newPerDay = 20 } = progress.review || {};

  const summary = deckTopics.length > 0 && (
    <p className="rv-sum">
      {card
        ? <><b>{plural(dueLeft, 'card')}</b> due and <b>{newLeft} new</b> left today. </>
        : null}
      Your deck has {plural(deckCards, 'card')} from {plural(deckTopics.length, 'topic')}{mastered > 0 && <>, {mastered} mastered</>}.
    </p>
  );

  if (!card) {
    if (!deckTopics.length) {
      // Start with the roadmap phase the person is on.
      const phase = hub.roadmap.find((p) => p.core.some((slug) => !isStudied(slug))) || hub.roadmap[0];
      const starter = phase.core.filter((slug) => topicsBySlug.has(slug));
      const starterCards = starter.reduce((n, slug) => n + topicsBySlug.get(slug).cardCount, 0);
      return (
        <div className="rv-done">
          <h2>Your deck is empty</h2>
          <p>
            Topics you mark as studied join your deck, and so do any you tick below. To begin, add the core topics
            of the roadmap phase you're on: {phase.title}, {plural(starterCards, 'card')}.
          </p>
          <button type="button" className="btn primary" onClick={async () => {
            await Promise.all(starter.map((slug) => updateTopic(slug, { inDeck: true })));
            load();
          }}>Add {phase.title} to my deck</button>
        </div>
      );
    }
    const next = [session.data.nextDueAt && new Date(session.data.nextDueAt), ...Object.values(answered)]
      .filter(Boolean).sort((a, b) => a - b)[0];
    return (
      <>
        {summary}
        <div className="rv-done is-clear">
          <h2>{done > 0 ? `Done: ${plural(done, 'card')} reviewed` : 'All caught up'}</h2>
          <p>
            {next ? <>The next card is due in {formatWait(Math.max(0, next - clock))}. </> : null}
            {newToday >= newPerDay
              ? `You've started today's ${newPerDay} new cards; more come tomorrow. `
              : session.data.newWaiting === 0 ? 'Every card in your deck has been seen. Add more topics below for new ones. ' : ''}
            Practising a topic below doesn't change its schedule.
          </p>
          <button type="button" className="btn-s" onClick={() => load()}>Check for due cards</button>
        </div>
      </>
    );
  }

  const topic = topicsBySlug.get(card.slug);
  return (
    <>
      {summary}
      <ReviewCard
        key={`${card.id}-${turn}`}
        card={card}
        topic={topic}
        section={sectionsById.get(topic?.section)}
        flipped={flipped}
        onFlip={flip}
        label={card.isNew ? 'New card' : 'Review'}
        done={done}
        total={done + queue.length}
        answers={ANSWERS.map((a) => ({ ...a, hint: formatWait(card.wait[a.key]), onClick: () => answer(a.grade) }))}
      />
    </>
  );
}

// One topic's cards in random order, for practice. Nothing is saved.
function Practice({ slug }) {
  const { topicsBySlug, sectionsById } = useContent();
  const [state, setState] = useState({ slug: null, queue: [], total: 0, error: '' });
  const [done, setDone] = useState(0);
  const [turn, setTurn] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const topic = topicsBySlug.get(slug);

  // Deals the cards in a new random order.
  const deal = useCallback((cards) => {
    const shuffled = cards.map((c) => ({ ...c, slug, r: Math.random() })).sort((a, b) => a.r - b.r);
    setState({ slug, cards, queue: shuffled, total: shuffled.length, error: '' });
    setDone(0);
    setFlipped(false);
  }, [slug]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    let cancelled = false;
    api.get(`/content/cards/${slug}`)
      .then(({ data }) => { if (!cancelled) deal(data.cards); })
      .catch((err) => { if (!cancelled) setState({ slug, cards: [], queue: [], total: 0, error: errorMessage(err, "Couldn't load these cards.") }); });
    return () => { cancelled = true; };
  }, [slug, deal, attempt]);

  const card = state.slug === slug ? state.queue[0] : null;
  const answer = useCallback((grade) => {
    if (!card || !flipped) return;
    setFlipped(false);
    setTurn((n) => n + 1);
    setState((s) => ({ ...s, queue: grade === 0 ? [...s.queue.slice(1), card] : s.queue.slice(1) }));
    if (grade !== 0) setDone((d) => d + 1);
  }, [card, flipped]);
  const flip = useCallback(() => setFlipped(true), []);
  useCardKeys(Boolean(card), flipped, flip, answer);

  const head = (
    <p className="rv-sum rv-prac-h">
      <b>Practising {topic?.title}.</b> Answers here don't change your review schedule.{' '}
      <Link to="/review">Back to review</Link>
    </p>
  );

  if (state.slug !== slug) return <>{head}<div className="skeleton rv-skel" /></>;
  if (state.error) return <>{head}<div className="rv-done"><h2>Couldn't load these cards</h2><p>{state.error}</p><button type="button" className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div></>;
  if (!card) {
    return (
      <>
        {head}
        <div className="rv-done is-clear">
          <h2>Practice round finished</h2>
          <p>You went through all {plural(state.total, 'card')} for {topic?.title}.</p>
          <div className="rv-done-b">
            <button type="button" className="btn primary" onClick={() => deal(state.cards)}>Practise again</button>
            <Link className="btn ghost" to={`/topics/${slug}`}>Read the notes</Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {head}
      <ReviewCard
        key={`${card.id}-${turn}`}
        card={card}
        topic={topic}
        section={sectionsById.get(topic?.section)}
        flipped={flipped}
        onFlip={flip}
        label="Practice"
        done={done}
        total={done + state.queue.length}
        answers={[
          { key: 'again', label: 'Again', hint: 'see it again', kbd: '1', onClick: () => answer(0) },
          { key: 'good', label: 'Got it', hint: 'next card', kbd: '3', primary: true, onClick: () => answer(2) },
        ]}
      />
    </>
  );
}

export default function Review() {
  const { hub, loading, error, reload, topicsBySlug } = useContent();
  const { user, canSignIn } = useAuth();
  const { loaded } = useProgress();
  const signInPath = useSignInPath();
  const [params] = useSearchParams();
  const practiceSlug = params.get('topic');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    document.title = 'Flashcard review · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  if (loading) return <main className="rv wrap"><div className="skeleton rv-skel" /></main>;
  if (error) {
    return (
      <main className="page-state">
        <h1>Couldn't load the flashcards</h1>
        <p>{error}</p>
        <button type="button" className="btn primary" onClick={reload}>Try again</button>
      </main>
    );
  }

  const practising = practiceSlug && topicsBySlug.has(practiceSlug);
  const totalCards = hub.topics.reduce((n, t) => n + t.cardCount, 0);

  let body;
  if (practising) body = <Practice slug={practiceSlug} />;
  else if (!user) {
    body = (
      <div className="rv-done">
        <h2>Sign in to keep a review schedule</h2>
        <p>
          Your deck and when each card comes back are saved to your account. Without signing in you can still
          practise any topic's cards below.
        </p>
        {canSignIn && <Link className="btn primary" to={signInPath}>Sign in with Google</Link>}
      </div>
    );
  } else if (!loaded) body = <div className="skeleton rv-skel" />;
  else body = <DailyReview reloadSignal={reloadKey} />;

  return (
    <main className="rv wrap">
      <header className="rv-head">
        <h1>Flashcard review</h1>
        <p className="lede">
          {totalCards} cards across every topic, on a spaced schedule: cards you know come back less often, cards
          you miss come back soon. A few minutes a day is enough.
        </p>
      </header>

      <div className="rv-main">{body}</div>

      <section className="dk" aria-labelledby="dk-h">
        <h2 id="dk-h" className="h-sec">{user ? 'Your deck' : 'Practise a topic'}</h2>
        <p className="h-sub">
          {user
            ? 'Ticked topics feed the daily review. Marking a topic studied ticks it for you. Practise any topic without changing its schedule.'
            : 'Flip through any topic’s cards. Nothing is saved.'}
        </p>
        <DeckList onChange={practising ? undefined : () => setReloadKey((k) => k + 1)} />
      </section>
    </main>
  );
}
