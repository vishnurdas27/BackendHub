import { useState } from 'react';
import './Flashcards.css';

// Flip through one topic's cards: question first, then the answer.
// (Spaced-repetition review across all topics lives on the Review page.)
export default function Flashcards({ cards, onClose }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = cards[index];

  const move = (to) => {
    setIndex(Math.max(0, Math.min(cards.length - 1, to)));
    setFlipped(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') move(index + 1);
    else if (e.key === 'ArrowLeft') move(index - 1);
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setFlipped((f) => !f); }
  };

  return (
    <div className="fc" tabIndex={0} onKeyDown={onKeyDown} aria-label="Flashcards">
      <div className="fc-top">
        <span className="lab">Card {index + 1} of {cards.length}</span>
        <button type="button" className="btn-s" onClick={onClose}>Done</button>
      </div>
      <button type="button" className={`fc-card${flipped ? ' flipped' : ''}`} onClick={() => setFlipped((f) => !f)} aria-live="polite">
        <span className="fc-side">{flipped ? 'Answer' : 'Question'}</span>
        <span className="fc-front" dangerouslySetInnerHTML={{ __html: card.front }} />
        {flipped && <span className="fc-back" dangerouslySetInnerHTML={{ __html: card.back }} />}
        {!flipped && <span className="fc-hint">Tap to show the answer</span>}
      </button>
      <div className="fc-nav">
        <button type="button" className="btn-s" disabled={index === 0} onClick={() => move(index - 1)}>← Previous</button>
        <button type="button" className="btn-s solid" disabled={index === cards.length - 1} onClick={() => move(index + 1)}>Next →</button>
      </div>
    </div>
  );
}
