import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { LAST_UPDATED, ISSUES_URL } from './legal';
import './Legal.css';

// Deletes the account and everything saved to it (DELETE /api/auth/me), after
// a second click that says what will go.
function DeleteAccount() {
  const { user, authLoading, signOut } = useAuth();
  const [step, setStep] = useState('idle');
  const [error, setError] = useState('');

  if (step === 'done') {
    return <p className="lg-done" role="status">Your account and everything saved to it have been deleted. You've been signed out.</p>;
  }
  if (authLoading) return null;
  if (!user) {
    return <p className="lg-note">When you're signed in, the button to delete your account is here.</p>;
  }

  async function remove() {
    setStep('busy');
    setError('');
    try {
      await api.delete('/auth/me');
      await signOut();
      setStep('done');
    } catch (err) {
      setError(errorMessage(err, "Your account couldn't be deleted. Please try again."));
      setStep('confirm');
    }
  }

  if (step === 'idle') {
    return <button type="button" className="btn-s lg-danger" onClick={() => setStep('confirm')}>Delete my account</button>;
  }
  return (
    <div className="lg-confirm" role="group" aria-label="Confirm deleting your account">
      <p>
        This deletes the account for <b>{user.email}</b> and everything saved to it: progress, review deck,
        scores, notes, answers and API Lab work. It can't be undone.
      </p>
      <div className="lg-acts">
        <button type="button" className="btn-s lg-danger solid" onClick={remove} disabled={step === 'busy'}>
          {step === 'busy' ? 'Deleting…' : 'Delete my account and data'}
        </button>
        <button type="button" className="btn-s" onClick={() => setStep('idle')} disabled={step === 'busy'}>Keep my account</button>
      </div>
      {error && <p className="lg-error" role="alert">{error}</p>}
    </div>
  );
}

export default function Privacy() {
  useEffect(() => {
    document.title = 'Privacy policy · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  return (
    <main className="legal wrap">
      <h1>Privacy policy</h1>
      <p className="lede">What Backend Hub keeps about you, why, and how to delete it.</p>
      <p className="lg-date">Last updated {LAST_UPDATED}</p>

      <section>
        <h2>The short version</h2>
        <ul>
          <li>You can read everything without an account. Signing in only saves your progress.</li>
          <li>Signing in with Google gives Backend Hub your name, email address and profile picture, and nothing else from your Google account.</li>
          <li>There are no ads and no analytics trackers, and your data is never sold.</li>
          <li>You can <a href="#delete">delete your account</a> and everything saved to it at any time.</li>
        </ul>
      </section>

      <section>
        <h2>What's saved when you sign in</h2>
        <dl>
          <dt>From Google</dt>
          <dd>Your name, email address and a link to your profile picture. They show who's signed in, and keep your study data with your account.</dd>
          <dt>Your study data</dt>
          <dd>
            Topics you've marked studied, quiz scores, the flashcards in your review deck and when each is due,
            notes you write, interview practice answers, test scores, project steps, API Lab results and saved
            code, and the days you studied, for your streak.
          </dd>
          <dt>How you use the site</dt>
          <dd>
            How long you spend on the site each day, how many flashcards you answer, and when you were last
            active. This fills in your dashboard and the site-wide figures described below.
          </dd>
        </dl>
      </section>

      <section>
        <h2>What stays in your browser</h2>
        <p>
          Your browser's storage on this device keeps your colour theme and your sign-in session. When you're
          not signed in, it also keeps your API Lab work and your progress in some lessons. Clearing this
          site's data in your browser settings removes all of it. Backend Hub doesn't use advertising or
          tracking cookies.
        </p>
      </section>

      <section>
        <h2>Who can see it</h2>
        <ul>
          <li><b>You.</b></li>
          <li>
            <b>The site's owner</b>, through a usage page. It lists each account's name, email address, join
            date and last visit, their time on the site and flashcards answered in the past week, and how many
            topics they've studied, plus site-wide totals. Your notes and answers aren't shown there.
          </li>
          <li>
            <b>The services that run the site</b>, only to run it:
            <ul>
              <li>Supabase stores the database and handles sign-in, on servers in Frankfurt, Germany.</li>
              <li>
                Render hosts the website and its server. Its logs record each request to the server (IP
                address, browser, the address requested and the time) and keep them for a short time.
              </li>
              <li>
                Google signs you in. The site's fonts also load from Google Fonts, so Google sees your IP
                address when a page loads.
              </li>
            </ul>
          </li>
        </ul>
        <p>Nobody else. Your data isn't sold, rented or shared for advertising.</p>
      </section>

      <section>
        <h2>Google user data</h2>
        <p>
          Backend Hub uses the name, email address and profile picture it receives from Google only to sign
          you in and show your account. Its use of information received from Google APIs adheres to
          the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services
          User Data Policy</a>, including the Limited Use requirements.
        </p>
      </section>

      <section id="delete">
        <h2>Keeping and deleting your data</h2>
        <p>
          Your data is kept for as long as you have an account. Deleting your account removes it, and
          everything saved to it, from the database straight away. Request logs at Render expire on their own.
        </p>
        <DeleteAccount />
      </section>

      <section>
        <h2>Children</h2>
        <p>Backend Hub isn't meant for children under 13, and doesn't knowingly keep data about them.</p>
      </section>

      <section>
        <h2>Changes and questions</h2>
        <p>
          If this policy changes, the date at the top changes with it. For questions, open an issue
          on <a href={ISSUES_URL}>the project's GitHub page</a>. The <Link to="/terms">terms of use</Link> cover
          the rest of how the site works.
        </p>
      </section>
    </main>
  );
}
