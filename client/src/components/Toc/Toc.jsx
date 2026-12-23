import './Toc.css';

// "On this page": a sticky list on wide screens, a collapsible one above the
// notes on narrower screens. The entry for the section being read is marked.
export function TocList({ items, active }) {
  return (
    <ol>
      {items.map((item) => (
        <li key={item.id}>
          <a href={`#${item.id}`} className={item.id === active ? 'on' : undefined}>{item.title}</a>
        </li>
      ))}
    </ol>
  );
}

export default function Toc({ items, active }) {
  return (
    <nav className="toc" aria-label="On this page">
      <h2>On this page</h2>
      <TocList items={items} active={active} />
    </nav>
  );
}
