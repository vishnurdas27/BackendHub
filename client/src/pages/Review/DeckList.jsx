import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { sectionStyle } from '../../utils/helpers';

// Every topic's flashcards by section: put topics in the deck or take them
// out (signed in), or practise one topic's cards. onChange runs after the
// deck changes, so the page can load the day's cards again.
export default function DeckList({ onChange }) {
  const { hub, topicsBySection } = useContent();
  const { user } = useAuth();
  const { topicState, updateTopic } = useProgress();

  const setDeck = async (slugs, inDeck) => {
    await Promise.all(slugs.map((slug) => updateTopic(slug, { inDeck })));
    onChange?.();
  };

  return (
    <div className="dk-secs">
      {hub.sections.map((s, i) => {
        const topics = topicsBySection.get(s.id) || [];
        const inDeck = topics.filter((t) => topicState(t.slug)?.inDeck);
        const out = topics.filter((t) => !topicState(t.slug)?.inDeck);
        return (
          <details key={s.id} className="dk-sec" style={sectionStyle(s)} open={user ? inDeck.length > 0 : i === 0}>
            <summary>
              <i aria-hidden="true" />
              <b>{s.name}</b>
              <span>{user ? `${inDeck.length} of ${topics.length} in deck` : `${topics.reduce((n, t) => n + t.cardCount, 0)} cards`}</span>
            </summary>
            {user && (
              <div className="dk-tools">
                {out.length > 0 && <button type="button" className="btn-s" onClick={() => setDeck(out.map((t) => t.slug), true)}>Add all {topics.length}</button>}
                {inDeck.length > 0 && <button type="button" className="btn-s" onClick={() => setDeck(inDeck.map((t) => t.slug), false)}>Remove all</button>}
              </div>
            )}
            <ul className="dk-list">
              {topics.map((t) => {
                const state = topicState(t.slug);
                const seen = state?.cardsSeen || 0;
                const due = state?.inDeck ? state.cardsDue || 0 : 0;
                return (
                  <li key={t.slug}>
                    {user && (
                      <input
                        type="checkbox"
                        checked={Boolean(state?.inDeck)}
                        onChange={(e) => setDeck([t.slug], e.target.checked)}
                        aria-label={`${t.title}: in my review deck`}
                      />
                    )}
                    <span className="dk-n">
                      <Link to={`/topics/${t.slug}`}>{t.title}</Link>
                      <small>
                        {t.cardCount} cards
                        {user && seen > 0 && `, ${seen} seen`}
                        {due > 0 && <span className="dk-due">, {due} due</span>}
                      </small>
                    </span>
                    <Link className="dk-prac" to={`/review?topic=${t.slug}`} aria-label={`Practise the ${t.title} cards`}>Practise</Link>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
