import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { sectionStyle } from '../../utils/helpers';
import './TopicSidebar.css';

// Left column on topic pages: quick links, then every topic by section with
// the current section open. Hidden on phones, where the Menu does this job.
export default function TopicSidebar({ currentSlug, currentSection }) {
  const { hub, topicsBySection } = useContent();
  const { user } = useAuth();
  const { isStudied } = useProgress();
  const test = hub.tests.find((t) => t.id === currentSection);
  const sectionName = hub.sections.find((s) => s.id === currentSection)?.name;

  return (
    <aside className="side" aria-label="All topics">
      <div className="quick">
        <Link to="/">Home</Link>
        <Link to="/review">Flashcard review</Link>
        <Link to="/interview">Interview prep</Link>
        {test && <Link to={`/tests/${test.id}`}>Section test · {sectionName}</Link>}
        <Link to="/lab">API Lab: write APIs</Link>
        <Link to="/glossary">Glossary</Link>
      </div>
      {hub.sections.map((s) => {
        const topics = topicsBySection.get(s.id) || [];
        const done = topics.filter((t) => isStudied(t.slug)).length;
        return (
          <details key={s.id} open={s.id === currentSection} style={sectionStyle(s)}>
            <summary>
              <span className="num">{s.id}</span>{s.name}
              {user && <span className="cnt">{done}/{topics.length}</span>}
            </summary>
            <ol>
              {topics.map((t) => (
                <li key={t.slug}>
                  <Link to={`/topics/${t.slug}`} className={`${t.slug === currentSlug ? 'cur' : ''}${isStudied(t.slug) ? ' is-done' : ''}`}
                    aria-current={t.slug === currentSlug ? 'page' : undefined}>
                    <span className="tick" />{t.title}
                    {t.hasLesson && <span className="lsn" title="Interactive lesson">★</span>}
                  </Link>
                </li>
              ))}
            </ol>
          </details>
        );
      })}
    </aside>
  );
}
