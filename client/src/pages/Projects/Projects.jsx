import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/axios';
import { useContent } from '../../context/ContentContext';
import HtmlContent from '../../components/HtmlContent/HtmlContent';
import SectionNav from '../../components/SectionNav/SectionNav';
import { fetchOnce, usePractice } from '../../utils/practice';
import { useSignInPath } from '../../utils/useSignInPath';
import { percent, sectionStyle } from '../../utils/helpers';
import { isBuilt } from '../../utils/routes';
import './Projects.css';

function Project({ project, done, canSave, onStep }) {
  const { sectionsById } = useContent();
  const section = sectionsById.get(project.section);
  const count = project.steps.filter((_, i) => done.has(`${project.key}:${i}`)).length;
  const total = project.steps.length;
  const links = project.links.filter((l) => isBuilt(l.href));

  return (
    <article className="pj secnav-target" id={`proj-${project.key}`} style={section ? sectionStyle(section) : undefined} aria-labelledby={`pj-h-${project.key}`}>
      <header className="pj-head">
        <div>
          <span className="pj-label">{project.label}</span>
          <h2 id={`pj-h-${project.key}`}>{project.title}</h2>
          <p className="pj-stack">{project.stack}</p>
        </div>
        {canSave && (
          <div className="pj-prog" role="img" aria-label={`${count} of ${total} steps done`}>
            <span><b>{count}</b>/{total} steps</span>
            <div><i style={{ width: `${percent(count, total)}%` }} /></div>
          </div>
        )}
      </header>
      <HtmlContent className="pj-sum" as="p" html={project.summary} />
      <ol className="pj-steps">
        {project.steps.map((step, i) => {
          const id = `${project.key}:${i}`;
          const checked = done.has(id);
          return (
            <li key={id} className={checked ? 'is-done' : undefined}>
              <label>
                {canSave
                  ? <input type="checkbox" checked={checked} onChange={(e) => onStep(id, e.target.checked)} />
                  : <span className="pj-n" aria-hidden="true">{i + 1}</span>}
                <span>
                  <b>{step.title}</b>
                  <HtmlContent as="span" className="pj-detail" html={step.detail} />
                </span>
              </label>
            </li>
          );
        })}
      </ol>
      {project.stretch.length > 0 && (
        <>
          <h3 className="pj-h3">Stretch goals</h3>
          <ul className="pj-stretch">
            {project.stretch.map((s, i) => <HtmlContent key={i} as="li" html={s} />)}
          </ul>
        </>
      )}
      {links.length > 0 && (
        <p className="pj-links">
          {links.map((l) => <Link key={l.href} to={l.href}>{l.label}</Link>)}
        </p>
      )}
    </article>
  );
}

// Twelve projects, one or more per section: real Node.js, Express and
// PostgreSQL builds, each a list of steps to tick off.
export default function Projects() {
  const { sectionsById } = useContent();
  const { steps, canSave, setStep } = usePractice();
  const signInPath = useSignInPath();
  const [state, setState] = useState({ projects: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    document.title = 'Practice projects · Backend Hub';
    return () => { document.title = 'Backend Hub'; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchOnce('/content/projects')
      .then((data) => { if (!cancelled) setState({ projects: data.projects, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ projects: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const { projects } = state;
  const done = useMemo(() => new Set(steps), [steps]);
  const totalSteps = projects ? projects.reduce((n, p) => n + p.steps.length, 0) : 0;
  // One chip per project, in its section's colour.
  const navItems = useMemo(() => (projects || []).map((p) => ({
    section: { ...sectionsById.get(p.section), id: p.key, name: p.label },
    count: p.steps.filter((_, i) => done.has(`${p.key}:${i}`)).length || undefined,
  })), [projects, sectionsById, done]);

  return (
    <main className="pjs wrap">
      <nav className="crumb" aria-label="Breadcrumb"><Link to="/practice">Practice</Link><span>/</span><span>Practice projects</span></nav>
      <header className="pjs-head">
        <h1>Practice projects</h1>
        <p className="lede">
          {projects ? projects.length : 'Twelve'} projects built with Node.js, Express and PostgreSQL, one or more for each
          section. Each is a list of steps; finished projects make good portfolio pieces.
        </p>
        {canSave
          ? projects && <p className="pjs-count">{steps.length} of {totalSteps} steps done</p>
          : <p className="pjs-count is-out"><Link to={signInPath}>Sign in with Google</Link> to tick steps off as you go.</p>}
      </header>

      {state.error && (
        <div className="page-state">
          <h2>Couldn't load the projects</h2>
          <p>{state.error}</p>
          <button type="button" className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}
      {!projects && !state.error && <div className="skeleton" style={{ height: 420, marginTop: 24 }} />}
      {projects && (
        <>
          <SectionNav items={navItems} prefix="proj-" label="Projects" />
          {projects.map((p) => <Project key={p.key} project={p} done={done} canSave={canSave} onStep={setStep} />)}
        </>
      )}
    </main>
  );
}
