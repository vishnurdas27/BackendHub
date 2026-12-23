import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useProgress } from '../../context/ProgressContext';
import './Quiz.css';

// "Check yourself": tap an answer to see whether it's right and why. Once
// every question is answered, a signed-in learner's score is saved (the
// server keeps their best).
export default function Quiz({ slug, questions }) {
  const { user } = useAuth();
  const { topicState, updateTopic } = useProgress();
  const [picked, setPicked] = useState({});
  const [round, setRound] = useState(0);

  const answered = Object.keys(picked).length;
  const score = questions.filter((q, i) => picked[i] === q.answer).length;
  const best = topicState(slug)?.quizBest;

  const choose = (qi, oi) => {
    if (picked[qi] !== undefined) return;
    const next = { ...picked, [qi]: oi };
    setPicked(next);
    if (Object.keys(next).length === questions.length && user) {
      const finalScore = questions.filter((q, i) => next[i] === q.answer).length;
      updateTopic(slug, { quizScore: finalScore, quizTotal: questions.length });
    }
  };

  const retry = () => {
    setPicked({});
    setRound((r) => r + 1);
  };

  if (!questions.length) return null;

  return (
    <section className="quiz" id="quiz">
      <h2>Check yourself</h2>
      <p className="sub">
        Tap an answer to see the explanation. <span className="score">{score} / {questions.length}</span>
        {best != null && <span className="best"> · Your best: {best} / {questions.length}</span>}
        {!user && answered === questions.length && <span className="best"> · Sign in to keep your best score.</span>}
      </p>
      {questions.map((q, qi) => {
        const choice = picked[qi];
        const done = choice !== undefined;
        return (
          <div className="qq" key={`${round}-${qi}`}>
            <p className="qt">{qi + 1}. {q.question}</p>
            <div className="opts">
              {q.options.map((opt, oi) => {
                let cls = '';
                if (done && oi === q.answer) cls = 'right';
                else if (done && oi === choice) cls = 'wrong';
                return (
                  <button key={oi} type="button" className={cls} disabled={done} onClick={() => choose(qi, oi)}
                    aria-pressed={choice === oi} dangerouslySetInnerHTML={{ __html: opt }} />
                );
              })}
            </div>
            {done && (
              <div className="why" role="status">
                <b>{choice === q.answer ? 'Correct. ' : 'Not quite. '}</b>
                <span dangerouslySetInnerHTML={{ __html: q.why }} />
              </div>
            )}
          </div>
        );
      })}
      {answered === questions.length && (
        <div className="quiz-end">
          <b>You scored {score} of {questions.length}.</b>
          <button type="button" className="btn-s" onClick={retry}>Try again</button>
        </div>
      )}
    </section>
  );
}
