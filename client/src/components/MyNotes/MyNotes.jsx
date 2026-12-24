import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useProgress } from '../../context/ProgressContext';
import Flashcards from '../Flashcards/Flashcards';
import { useSignInPath } from '../../utils/useSignInPath';
import './MyNotes.css';

const SAVE_DELAY = 800;

// Flashcards (add to review deck, practise now) and the learner's own notes
// for the topic. Notes save themselves a moment after typing stops.
export default function MyNotes({ slug, title, cards }) {
  const { user, canSignIn } = useAuth();
  const signInPath = useSignInPath();
  const { topicState, updateTopic } = useProgress();
  const [practising, setPractising] = useState(false);
  const [note, setNote] = useState({ slug: null, body: '', status: '' });
  const pending = useRef(null);
  const inDeck = Boolean(topicState(slug)?.inDeck);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    api.get(`/notes/${slug}`)
      .then(({ data }) => {
        if (!cancelled) setNote({ slug, body: data.body, status: data.updatedAt ? `Saved ${new Date(data.updatedAt).toLocaleString()}` : 'Saved automatically.' });
      })
      .catch((err) => { if (!cancelled) setNote({ slug, body: '', status: errorMessage(err, "Couldn't load your notes.") }); });
    return () => { cancelled = true; };
  }, [userId, slug]);

  // Save any unsaved typing when leaving the topic.
  useEffect(() => () => {
    if (pending.current) {
      clearTimeout(pending.current.timer);
      api.put(`/notes/${pending.current.slug}`, { body: pending.current.body }).catch(() => {});
    }
  }, [slug]);

  const save = (body) => {
    pending.current = null;
    setNote((n) => ({ ...n, status: 'Saving…' }));
    api.put(`/notes/${slug}`, { body })
      .then(() => setNote((n) => (n.body === body ? { ...n, status: 'Saved.' } : n)))
      .catch((err) => setNote((n) => ({ ...n, status: `Not saved: ${errorMessage(err)}` })));
  };

  const onChange = (e) => {
    const body = e.target.value;
    setNote({ slug, body, status: 'Typing…' });
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { slug, body, timer: setTimeout(() => save(body), SAVE_DELAY) };
  };

  const loaded = note.slug === slug;

  return (
    <section className="mynotes" id="my-notes">
      <div className="deckbox">
        <div>
          <div className="lab">Flashcards</div>
          <p>
            <b>{cards.length} cards</b> for this topic. Add them to your deck and they'll come back for review on a
            spaced schedule (1, 3, 7, 16 days…).
          </p>
        </div>
        <div className="deck-b">
          {user && (
            <button type="button" className={`btn-s${inDeck ? '' : ' solid'}`} aria-pressed={inDeck} onClick={() => updateTopic(slug, { inDeck: !inDeck })}>
              {inDeck ? '✓ In your review deck' : 'Add to my review deck'}
            </button>
          )}
          {inDeck && <Link className="btn-s" to="/review">Open review</Link>}
          <button type="button" className="btn-s" onClick={() => setPractising((p) => !p)} aria-expanded={practising}>
            {practising ? 'Hide cards' : 'Practise these now'}
          </button>
        </div>
      </div>
      {practising && <Flashcards cards={cards} onClose={() => setPractising(false)} />}

      <div className="lab notes-lab">My notes</div>
      {user ? (
        <>
          <label htmlFor={`note-${slug}`} className="visually-hidden">My notes for {title}</label>
          <textarea
            id={`note-${slug}`}
            className="note-ta"
            rows={5}
            maxLength={20000}
            value={loaded ? note.body : ''}
            disabled={!loaded}
            onChange={onChange}
            placeholder="Write it in your own words: what clicked, what confused you, examples from your own projects…"
          />
          <div className="note-meta" aria-live="polite">{loaded ? note.status : 'Loading your notes…'}</div>
        </>
      ) : (
        <p className="notes-signin">
          {canSignIn
            ? <><Link className="lnk-btn" to={signInPath}>Sign in with Google</Link> to keep your own notes for each topic, saved to your account.</>
            : 'Your own notes for each topic are saved to your account once sign-in is set up.'}
        </p>
      )}
    </section>
  );
}
