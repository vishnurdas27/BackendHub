// True when a link leads to one of the app's pages. Every page of the
// original site has been rebuilt, so this only filters out links the notes
// carry that the app has no page for.
export function isBuilt(href = '') {
  const path = href.split('#')[0].split('?')[0];
  return path === '/' || /^\/(topics|lessons|roadmap|review|practice|interview|tests|projects|glossary|code|labs|lab|dashboard|import|login)(\/|$)/.test(path);
}
