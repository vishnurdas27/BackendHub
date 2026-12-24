import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { localDay } from '../../utils/helpers';
import './Import.css';

const COMMAND = "copy(localStorage.getItem('hub-v2'))";

// The old site kept everything in the browser, under localStorage 'hub-v2'.
// Accepts that text (or a file holding it), also when it was quoted twice.
function parseOld(text) {
  let value = JSON.parse(text.trim());
  if (typeof value === 'string') value = JSON.parse(value);
  if (!value || typeof value !== 'object' || !(value.p || value.n || value.l)) {
    throw new Error('This doesn’t look like progress from the old Backend Hub site.');
  }
  return value;
}

const filled = (v) => (typeof v === 'string' ? v : v?.t || '').trim().length > 0;

// What's in the file, before importing.
function summarize(state) {
  const p = state.p || {};
  const n = state.n || {};
  const l = state.l || {};
  const count = (o, keep = Boolean) => Object.values(o || {}).filter(keep).length;
  return [
    ['done', ['topic studied', 'topics studied'], count(p.done)],
    ['quiz', ['quiz score', 'quiz scores'], count(p.quiz, (v) => v != null)],
    ['srs', ['flashcard on a review schedule', 'flashcards on a review schedule'], count(p.srs)],
    ['tests', ['section test score', 'section test scores'], count(p.tests, (v) => v != null)],
    ['proj', ['project step done', 'project steps done'], count(p.proj)],
    ['conf', ['interview question marked “I can answer this”', 'interview questions marked “I can answer this”'], count(p.conf)],
    ['ans', ['interview answer written', 'interview answers written'], count(n.ans, filled)],
    ['notes', ['topic note', 'topic notes'], count(n.notes, filled)],
    ['act', ['day of study history', 'days of study history'], count(p.act)],
    ['lab', ['API Lab result', 'API Lab results'], count(p.lab)],
    ['code', ['piece of API Lab code', 'pieces of API Lab code'], count(l.code) + count(l.proj)],
  ].filter(([, , k]) => k > 0);
}

const RESULT = [
  ['topicsStudied', 'topic studied', 'topics studied'],
  ['quizScores', 'quiz score', 'quiz scores'],
  ['cards', 'flashcard on your review schedule', 'flashcards on your review schedule'],
  ['tests', 'section test score', 'section test scores'],
  ['projectSteps', 'project step', 'project steps'],
  ['interviewReady', 'interview question you can answer', 'interview questions you can answer'],
  ['interviewAnswers', 'interview answer', 'interview answers'],
  ['notes', 'topic note', 'topic notes'],
  ['studyDays', 'day of study history', 'days of study history'],
  ['labResults', 'API Lab result', 'API Lab results'],
  ['labSaves', 'piece of API Lab code', 'pieces of API Lab code'],
];
const label = (n, one, many) => (n === 1 ? one : many);
// Which result count answers which line of the preview.
const RESULT_FOR = {
  done: 'topicsStudied', quiz: 'quizScores', srs: 'cards', tests: 'tests', proj: 'projectSteps', conf: 'interviewReady',
  ans: 'interviewAnswers', notes: 'notes', act: 'studyDays', lab: 'labResults', code: 'labSaves',
};

export default function Import() {
  const { user, authLoading, canSignIn, signIn } = useAuth();
  const [text, setText] = useState('');
  const [status, setStatus] = useState({ busy: false, error: '', imported: null, expected: [] });

  useEffect(() => {
    document.title = 'Import from the old site · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  let state = null;
  let parseError = '';
  if (text.trim()) {
    try {
      state = parseOld(text);
    } catch (err) {
      parseError = err instanceof SyntaxError ? 'This isn’t complete JSON. Copy all of it again, or choose the file.' : err.message;
    }
  }
  const summary = state ? summarize(state) : [];

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then(setText).catch(() => setStatus((s) => ({ ...s, error: 'Couldn’t read that file.' })));
  };

  const onImport = async () => {
    setStatus({ busy: true, error: '', imported: null, expected: [] });
    try {
      const { data } = await api.post('/import', { state, today: localDay() });
      setStatus({ busy: false, error: '', imported: data.imported, expected: summary });
    } catch (err) {
      setStatus({ busy: false, error: errorMessage(err), imported: null, expected: [] });
    }
  };

  if (status.imported) {
    const brought = RESULT.filter(([key]) => status.imported[key] > 0);
    const skipped = status.expected.some(([key, , k]) => (status.imported[RESULT_FOR[key]] ?? 0) < k);
    return (
      <main className="imp wrap">
        <h1>Your progress is in</h1>
        {brought.length ? (
          <ul className="imp-list">
            {brought.map(([key, one, many]) => <li key={key}><b>{status.imported[key]}</b> {label(status.imported[key], one, many)}</li>)}
          </ul>
        ) : (
          <p className="lede">There was nothing in that file this site could use.</p>
        )}
        {skipped && <p className="imp-note">Some entries were left out: they point to topics, cards, questions or exercises this site doesn’t have.</p>}
        <p className="imp-note">Nothing you had here was replaced: scores kept the higher of the two, and notes or answers that differed were added under yours.</p>
        {/* A full page load, so every page picks up the imported progress. */}
        <a className="btn primary" href="/dashboard">Open your dashboard</a>
      </main>
    );
  }

  return (
    <main className="imp wrap">
      <nav className="crumb" aria-label="Breadcrumb"><Link to="/dashboard">Dashboard</Link><span>/</span><span>Import</span></nav>
      <h1>Bring your progress from the old site</h1>
      <p className="lede">
        The original Backend Hub kept your progress in the browser you used. Copy it from there and paste it
        here to add it to your account: topics studied, quiz and test scores, flashcards, project steps,
        interview answers, notes and API Lab work.
      </p>

      <ol className="imp-steps">
        <li>
          <b>Open the old Backend Hub</b> in the browser you studied in.
        </li>
        <li>
          <b>Copy your progress.</b> At the bottom of its dashboard, under <i>Export progress</i>, choose
          <i> Copy to clipboard</i> or <i>Save as a file</i>. If your copy doesn’t have that section, open the
          browser console (F12, then Console), paste this line and press Enter:
          <code className="imp-cmd">{COMMAND}</code>
          Your progress is then on the clipboard.
        </li>
        <li>
          <b>Paste it below</b>, or choose the file you saved.
        </li>
      </ol>

      {!authLoading && !user ? (
        <div className="imp-box">
          <p>Sign in first: the import goes into your account.</p>
          {canSignIn ? <button type="button" className="btn primary" onClick={() => signIn()}>Sign in with Google</button> : <Link className="btn primary" to="/login">Sign in</Link>}
        </div>
      ) : (
        <div className="imp-box">
          <label className="imp-label" htmlFor="imp-text">Your progress</label>
          <textarea
            id="imp-text"
            className="imp-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='{"p":{"done":{…},"quiz":{…}},"n":{…},"l":{…}}'
            spellCheck={false}
            rows={6}
          />
          <div className="imp-file">
            <label className="btn-s" htmlFor="imp-file">Choose a file</label>
            <input id="imp-file" type="file" accept=".json,application/json,text/plain" onChange={onFile} className="visually-hidden" />
            {text && <button type="button" className="lnk-btn" onClick={() => setText('')}>Clear</button>}
          </div>
          {parseError && <p className="imp-error" role="alert">{parseError}</p>}
          {state && (
            <div className="imp-preview">
              <h2>In this file</h2>
              {summary.length ? (
                <ul className="imp-list">
                  {summary.map(([key, [one, many], k]) => <li key={key}><b>{k}</b> {label(k, one, many)}</li>)}
                </ul>
              ) : <p>No progress saved in it yet.</p>}
              <p className="imp-note">Importing only adds. It never lowers a score or replaces anything you’ve done here, so it’s safe to run more than once.</p>
              <button type="button" className="btn primary" onClick={onImport} disabled={status.busy || !summary.length}>
                {status.busy ? 'Importing…' : 'Import into my account'}
              </button>
            </div>
          )}
          {status.error && <p className="imp-error" role="alert">Couldn’t import: {status.error}</p>}
        </div>
      )}
    </main>
  );
}
