import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LAST_UPDATED, ISSUES_URL } from './legal';
import './Legal.css';

export default function Terms() {
  useEffect(() => {
    document.title = 'Terms of use · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  return (
    <main className="legal wrap">
      <h1>Terms of use</h1>
      <p className="lede">The rules for using Backend Hub, in plain words.</p>
      <p className="lg-date">Last updated {LAST_UPDATED}</p>

      <section>
        <h2>Using Backend Hub</h2>
        <p>
          Backend Hub is a free site for learning backend engineering. You can read it without an account;
          signing in with Google saves your progress. By using the site you agree to these terms and to
          the <Link to="/privacy">privacy policy</Link>.
        </p>
      </section>

      <section>
        <h2>Your account</h2>
        <p>
          Accounts come from Google sign-in, one per Google account. Keep your Google account secure: whoever
          can sign in to it can use your Backend Hub account. You can <Link to="/privacy#delete">delete your
          account</Link> at any time.
        </p>
      </section>

      <section>
        <h2>Fair use</h2>
        <p>Please don't:</p>
        <ul>
          <li>try to get into other people's accounts or data;</li>
          <li>attack, overload or scrape the site or its server in ways that slow it down for others;</li>
          <li>use the site to break the law.</li>
        </ul>
        <p>Accounts that do may be removed.</p>
      </section>

      <section>
        <h2>What you write</h2>
        <p>
          Your notes and answers stay yours. Backend Hub stores them only so you can see them again; they
          aren't published or shown to other people.
        </p>
      </section>

      <section>
        <h2>The study material</h2>
        <p>
          The lessons, notes, quizzes and examples are for learning. They're written with care but can contain
          mistakes or go out of date, so check the official documentation before relying on them for real
          systems. Code you run in the API Lab runs in your own browser.
        </p>
      </section>

      <section>
        <h2>No guarantees</h2>
        <p>
          Backend Hub is free and provided as it is, without warranties. It may sometimes be unavailable, and it
          may change or shut down. As far as the law allows, the site's owner isn't liable for losses from
          using it, including lost progress.
        </p>
      </section>

      <section>
        <h2>Changes and questions</h2>
        <p>
          These terms may change; the date at the top shows the latest version. Using the site after a change
          means you accept the new terms. For questions, open an issue on <a href={ISSUES_URL}>the project's
          GitHub page</a>.
        </p>
      </section>
    </main>
  );
}
