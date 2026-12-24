// The person's own date as YYYY-MM-DD, so streaks follow their midnight.
export function localDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Inline CSS variables that colour a page or card in its section's colour.
// A section's colour for the current theme: as designed on the light theme,
// lifted towards white on the dark one so text and marks in it stay readable.
export function themedColor(color) {
  return color && `light-dark(${color}, color-mix(in oklab, ${color} 55%, #fff))`;
}

export function sectionStyle(section) {
  return section
    ? { '--sc': themedColor(section.color), '--sc-bg': `light-dark(${section.bg}, color-mix(in oklab, ${section.color} 24%, #171F2D))` }
    : undefined;
}

export function percent(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function getInitials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';
}

// The glossary page's anchor for a term: "API gateway" -> "g-api-gateway".
export function glossaryId(term) {
  return `g-${term.replace(/\s*\(.*\)\s*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}
