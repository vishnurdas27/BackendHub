import { useState } from 'react';
import { Link } from 'react-router-dom';
import './InterviewQuestions.css';

// A topic's interview questions. Try answering first, then reveal the model
// answer. (Saving answers and "I can answer this" arrives with the Interview
// page in the next phase.)
export default function InterviewQuestions({ title, questions }) {
  const [open, setOpen] = useState({});
  if (!questions.length) return null;

  return (
    <section className="extra" id="interview">
      <h2>Interview questions</h2>
      <p className="sub">Answer out loud or on paper before revealing the model answer. <Link to="/interview">All interview questions →</Link></p>
      {questions.map((q) => {
        const level = (q.level || 'Basic').toLowerCase();
        const shown = Boolean(open[q.id]);
        return (
          <div className="iq" key={q.id}>
            <div className="iq-h">
              <span className={`lvl lvl-${level}`}>{q.level}</span>
              <span className="iq-t">{title}</span>
            </div>
            <div className="iq-q" dangerouslySetInnerHTML={{ __html: q.question }} />
            <button type="button" className="btn-s" aria-expanded={shown} onClick={() => setOpen((o) => ({ ...o, [q.id]: !shown }))}>
              {shown ? 'Hide model answer' : 'Show model answer'}
            </button>
            {shown && (
              <div className="model">
                <div className="lab">Model answer</div>
                <div dangerouslySetInnerHTML={{ __html: q.model }} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
