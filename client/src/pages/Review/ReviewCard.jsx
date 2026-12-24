import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { sectionStyle } from '../../utils/helpers';

// One flashcard: the question, then (after "Show answer") the answer and the
// buttons for how well it was known. answers: [{ key, label, hint, kbd,
// primary, onClick }]; the primary one gets focus when the answer shows.
export default function ReviewCard({ card, topic, section, flipped, onFlip, answers, label, done, total }) {
  const primary = useRef(null);

  useEffect(() => {
    if (flipped) primary.current?.focus({ preventScroll: true });
  }, [flipped]);

  return (
    <article className="rv-card" style={sectionStyle(section)} aria-label="Flashcard">
      <div className="rv-top">
        <Link className="rv-topic" to={`/topics/${card.slug}`}><i aria-hidden="true" />{topic?.title || card.slug}</Link>
        <span className="rv-count">{label}</span>
      </div>
      <div className="rv-bar" aria-hidden="true"><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>

      <div className="rv-q" dangerouslySetInnerHTML={{ __html: card.front }} />
      <div aria-live="polite">
        {flipped && <div className="rv-a" dangerouslySetInnerHTML={{ __html: card.back }} />}
      </div>

      <div className="rv-actions">
        {!flipped ? (
          <button type="button" className="rv-show" onClick={onFlip}>Show answer <kbd>Space</kbd></button>
        ) : (
          <div className="rv-grades" role="group" aria-label="How well did you know it?" style={{ '--n': answers.length }}>
            {answers.map((a) => (
              <button key={a.key} type="button" ref={a.primary ? primary : undefined} className={`rv-g g-${a.key}`} onClick={a.onClick}>
                <b>{a.label}</b>
                <small>{a.hint}</small>
                <kbd>{a.kbd}</kbd>
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
