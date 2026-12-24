import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useProgress } from '../../context/ProgressContext';
import { sectionStyle } from '../../utils/helpers';
import './TopicSidebar.css';

// Left column on topic pages: every topic by section, with the current
// section open. Hidden on narrow screens, where the Topics tab does this job.
export default function TopicSidebar({ currentSlug, currentSection }) {
  const { hub, topicsBySection } = useContent();
  const { user } = useAuth();
  const { isStudied } = useProgress();

  return (
    <aside className="side" aria-label="All topics">
      <Link className="side-all" to="/topics">All topics</Link>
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
