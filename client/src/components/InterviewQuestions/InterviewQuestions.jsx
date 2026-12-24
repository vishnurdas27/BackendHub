import { Link } from 'react-router-dom';
import { useInterview } from '../../utils/interview';
import InterviewQuestion from './InterviewQuestion';
import './InterviewQuestions.css';

// A topic's interview questions, at the end of its page. Answers and "I can
// answer this" are the same ones the interview page shows.
export default function InterviewQuestions({ questions }) {
  const { answers, loaded, canSave, save } = useInterview();
  if (!questions.length) return null;
  const ready = questions.filter((q) => answers[q.id]?.confident).length;

  return (
    <section className="extra" id="interview">
      <h2>Interview questions</h2>
      <p className="sub">
        Answer in your own words before you look at the model answer.
        {canSave && loaded && ready > 0 && ` You can answer ${ready} of ${questions.length}.`}
        {' '}<Link to="/interview">All interview questions</Link>
      </p>
      {questions.map((q) => (
        <InterviewQuestion
          key={`${q.id}-${loaded}`}
          q={q}
          saved={answers[q.id]}
          canSave={canSave}
          onSave={save}
        />
      ))}
    </section>
  );
}
