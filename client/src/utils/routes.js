// Which parts of the original site are built in React yet. Navigation only
// links to pages that work; the rest are listed once, as "coming soon", and
// their addresses show the ComingSoon page (links inside the notes use them).

export const COMING_SOON = [
  { path: 'lab', title: 'API Lab', text: 'Write Express + PostgreSQL APIs in the browser and pass the tests.' },
  { path: 'tests/:id', title: 'Section tests', text: 'Mixed questions across a whole section.' },
  { path: 'interview', title: 'Interview prep', text: 'Every interview question in one place, with model answers.' },
  { path: 'dashboard', title: 'Dashboard', text: 'Progress by section, quiz scores and weak spots.' },
  { path: 'glossary', title: 'Glossary', text: 'Backend terms in one line each.' },
  { path: 'projects', title: 'Practice projects', text: 'One project per section, step by step.' },
  { path: 'labs', title: 'Hands-on labs', text: 'Guided mini-projects with real tools.' },
  { path: 'code', title: 'Code examples', text: 'Runnable scripts with their output.' },
  { path: 'lab/:id', title: 'API Lab exercise', hidden: true },
];

// True when a link leads to a page that works today.
export function isBuilt(href = '') {
  const path = href.split('#')[0].split('?')[0];
  return path === '/' || /^\/(topics|lessons|roadmap|review|login)(\/|$)/.test(path);
}
