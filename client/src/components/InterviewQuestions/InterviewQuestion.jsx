import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSignInPath } from '../../utils/useSignInPath';

const SAVE_AFTER_MS = 800;

// One interview question: write an answer in your own words, then compare
// with the model answer and mark whether you could answer it in an interview.
// saved is { answer, confident } or undefined; onSave(id, changes) saves.
// The answer is saved a moment after typing stops, and when leaving the box.
export default function InterviewQuestion({ q, topic, saved, canSave, onSave }) {
  const fieldId = useId();
  const signInPath = useSignInPath();
  const [draft, setDraft] = useState(saved?.answer || '');
  const [writing, setWriting] = useState(Boolean(saved?.answer));
  const [showModel, setShowModel] = useState(false);
  const [status, setStatus] = useState('');
  const pending = useRef(null);
  const confident = Boolean(saved?.confident);
  const level = (q.level || 'Basic').toLowerCase();

  const flush = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    const { text } = pending.current;
    pending.current = null;
    setStatus('Saving…');
    Promise.resolve(onSave(q.id, { answer: text })).then(() => setStatus('Saved'));
  };
  // Leaving the page saves what's typed.
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => () => flushRef.current(), []);

  const onType = (e) => {
    const text = e.target.value;
    setDraft(text);
    if (!canSave) return;
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { text, timer: setTimeout(flush, SAVE_AFTER_MS) };
    setStatus('');
  };

  return (
    <article className={`iq${confident ? ' is-confident' : ''}`} id={`q-${q.id.replace(':', '-')}`}>
      <div className="iq-h">
        <span className={`lvl lvl-${level}`}>{q.level}</span>
        {topic && (topic.href ? <Link className="iq-t" to={topic.href}>{topic.title}</Link> : <span className="iq-t">{topic.title}</span>)}
        {confident && <span className="iq-ok">You can answer this</span>}
      </div>
      <div className="iq-q" dangerouslySetInnerHTML={{ __html: q.question }} />

      {writing && (
        <div className="iq-ans">
          <label className="iq-lab" htmlFor={fieldId}>
            Your answer
            {status && <span className="iq-status" aria-live="polite">{status}</span>}
          </label>
          <textarea
            id={fieldId}
            value={draft}
            onChange={onType}
            onBlur={flush}
            rows={4}
            maxLength={6000}
            placeholder="Answer as you would out loud: what it is, why it matters, a trade-off."
          />
          {!canSave && <p className="iq-note"><Link to={signInPath}>Sign in</Link> to keep your answers.</p>}
        </div>
      )}

      <div className="iq-acts">
        {!writing && (
          <button type="button" className="btn-s" onClick={() => setWriting(true)}>Write your answer</button>
        )}
        <button type="button" className="btn-s" aria-expanded={showModel} onClick={() => setShowModel((v) => !v)}>
          {showModel ? 'Hide model answer' : 'Show model answer'}
        </button>
        {canSave && (
          <label className="iq-conf">
            <input type="checkbox" checked={confident} onChange={(e) => onSave(q.id, { confident: e.target.checked })} />
            I can answer this
          </label>
        )}
      </div>

      {showModel && (
        <div className="model">
          <div className="lab">Model answer</div>
          <div dangerouslySetInnerHTML={{ __html: q.model }} />
        </div>
      )}
    </article>
  );
}
