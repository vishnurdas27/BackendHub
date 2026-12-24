import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { percent, sectionStyle } from '../../utils/helpers';
import { useLab } from '../../utils/lab';
import { isBuilt } from '../../utils/routes';
import './Roadmap.css';

// Eight phases from the first Express route to interview-ready. A phase's
// progress counts its core topics marked studied and its API Lab exercises
// passed, as on the original site.
export default function Roadmap() {
  const { hub, topicsBySlug, sectionsById, lessonsByHref } = useContent();
  const { isStudied } = useProgress();
  const { results } = useLab();
  const exercises = new Map(hub.lab.exercises.map((x) => [x.id, x]));

  const phases = hub.roadmap.map((phase, index) => {
    const done = phase.core.filter((slug) => isStudied(slug)).length;
    const labs = phase.labs.filter((id) => exercises.has(id));
    const labsDone = labs.filter((id) => results[id]?.passed).length;
    return { ...phase, labs, index, done, labsDone, pct: percent(done + labsDone, phase.core.length + labs.length) };
  });
  const currentIndex = Math.max(0, phases.findIndex((p) => p.pct < 100));
  const finished = phases.filter((p) => p.pct === 100).length;
  const [picked, setPicked] = useState(null);
  const shown = phases[picked ?? currentIndex];
  const nextTopic = shown.core.find((slug) => !isStudied(slug));
  const lessons = [...new Set(shown.core.map((slug) => topicsBySlug.get(slug)?.lesson).filter(Boolean))]
    .map((href) => lessonsByHref.get(href)).filter(Boolean);
  const checks = shown.checks.filter((c) => isBuilt(c.href) && !c.href.startsWith('/lessons/'));
  if (!checks.length) {
    shown.core.slice(0, 3).forEach((slug) => checks.push({ href: `/topics/${slug}#quiz`, label: `${topicsBySlug.get(slug)?.title} quiz` }));
  }

  const chip = (slug) => {
    const t = topicsBySlug.get(slug);
    if (!t) return null;
    return (
      <Link key={slug} to={`/topics/${slug}`} className={`chip${isStudied(slug) ? ' is-done' : ''}`} style={sectionStyle(sectionsById.get(t.section))}>
        <span className="tick" />{t.title}
      </Link>
    );
  };

  return (
    <>
      <p className="rm-sum">
        <span><b>{finished}</b> of {phases.length} phases complete</span>
        <span>Now on: <b>{phases[currentIndex].title}</b></span>
      </p>
      <ol className="rm-track" role="tablist" aria-label="Roadmap phases">
        {phases.map((p) => (
          <li key={p.title} className={`${p.pct === 100 ? 'done' : ''} ${p.index === currentIndex ? 'cur' : ''}`}>
            <button type="button" role="tab" aria-selected={p === shown} onClick={() => setPicked(p.index)}>
              <span className="rm-ring" style={{ '--p': p.pct }}><b>{p.pct === 100 ? '✓' : p.index + 1}</b></span>
              <span className="rm-t">{p.title}</span>
              <small>{p.index === currentIndex ? 'You are here' : p.weeks}</small>
            </button>
          </li>
        ))}
      </ol>
      <div className="rm-detail" role="tabpanel">
        <div className="rm-dh">
          <div>
            <p className="lab">Phase {shown.index + 1} · {shown.weeks}</p>
            <h3>{shown.title}</h3>
            <p>{shown.goal}</p>
          </div>
          <div className="rm-dp">
            <span>
              {shown.pct === 100 ? <span className="rm-done">Phase complete</span> : `${shown.done} of ${shown.core.length} core topics studied`}
              {shown.pct < 100 && shown.labs.length > 0 && `, ${shown.labsDone} of ${shown.labs.length} lab exercises passed`}
            </span>
            <div className="bar"><i style={{ width: `${shown.pct}%` }} /></div>
            {nextTopic && (
              <Link className="btn primary" to={`/topics/${nextTopic}`}>
                {shown.done ? 'Continue' : 'Start'}: {topicsBySlug.get(nextTopic)?.title}
              </Link>
            )}
          </div>
        </div>
        <div className="rm-cols">
          <div>
            <h4>Read</h4>
            <div className="chips">{shown.core.map(chip)}</div>
            {shown.optional.length > 0 && (
              <details className="rm-opt">
                <summary>Go deeper ({shown.optional.length} optional)</summary>
                <div className="chips">{shown.optional.map(chip)}</div>
              </details>
            )}
          </div>
          <div>
            <h4>Try it</h4>
            <ul className="rm-labs">
              {shown.labs.map((id) => (
                <li key={id} className={results[id]?.passed ? 'is-done' : undefined}>
                  <Link to={`/lab/${id}`}><i /><span>{exercises.get(id).title}</span><small>{results[id]?.passed ? 'Passed' : 'API Lab'}</small></Link>
                </li>
              ))}
              {lessons.map((l) => (
                <li key={l.href}>
                  <Link to={l.href} style={sectionStyle(sectionsById.get(l.section))}><i /><span>{l.title}</span></Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4>Check yourself</h4>
            <ul className="rm-chk">
              {checks.map((c) => <li key={c.href}><Link to={c.href}>{c.label}</Link></li>)}
            </ul>
          </div>
        </div>
        <div className="rm-pager">
          <button type="button" className="btn-s" disabled={shown.index === 0} onClick={() => setPicked(shown.index - 1)}>← Previous phase</button>
          <button type="button" className="btn-s" disabled={shown.index === phases.length - 1} onClick={() => setPicked(shown.index + 1)}>Next phase →</button>
        </div>
      </div>
    </>
  );
}
