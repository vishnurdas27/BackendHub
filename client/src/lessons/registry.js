// Each lesson's script (with its styles), loaded only when the lesson opens.
// The markup comes from the API (GET /content/lessons/:name). A lesson's
// script is the file with its name in this folder.
const modules = import.meta.glob(['./*.js', '!./kit.js', '!./registry.js']);

export const LESSON_SCRIPTS = Object.fromEntries(
  Object.entries(modules).map(([file, load]) => [file.slice(2, -3), load]),
);
