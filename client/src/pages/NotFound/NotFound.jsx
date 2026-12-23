import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <main className="page-state">
      <h1>Page not found</h1>
      <p>That address isn't part of Backend Hub. Try the search box at the top, or go back home.</p>
      <Link className="btn primary" to="/">Go home</Link>
    </main>
  );
}
