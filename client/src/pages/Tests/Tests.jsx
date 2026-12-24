import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { usePractice } from '../../utils/practice';
import { sectionStyle } from '../../utils/helpers';
import './Tests.css';

// The ten section tests, with the signed-in person's best score on each.
export default function Tests() {
  const { hub, loading, sectionsById } = useContent();
  const { tests: results, loaded } = usePractice();

  useEffect(() => {
    document.title = 'Section tests · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  if (loading || !hub) return <main className="tl wrap"><div className="skeleton" style={{ height: 320 }} /></main>;
  const taken = hub.tests.filter((t) => results[t.id]).length;

  return (
    <main className="tl wrap">
      <nav className="crumb" aria-label="Breadcrumb"><Link to="/practice">Practice</Link><span>/</span><span>Section tests</span></nav>
      <header className="tl-head">
        <h1>Section tests</h1>
        <p className="lede">
          One test per section, {hub.tests[0]?.questions || 15} mixed questions each. Take one once you've read most
          of a section: the breakdown at the end shows which topics to go back to.
        </p>
        {loaded && taken > 0 && <p className="tl-taken">You've taken {taken} of {hub.tests.length}.</p>}
      </header>
      <ol className="tl-list">
        {hub.tests.map((t) => {
          const s = sectionsById.get(t.id);
          const r = results[t.id];
          return (
            <li key={t.id} style={s ? sectionStyle(s) : undefined}>
              <Link to={`/tests/${t.id}`}>
                <span className="tt-no">{t.id}</span>
                <span className="tl-name">
                  <b>{s?.name || t.title}</b>
                  <span>{t.questions} questions</span>
                </span>
                <span className={`tl-score${r ? '' : ' is-none'}`}>
                  {r ? <><b>{r.best}</b>/{r.total} best</> : 'Not taken'}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
