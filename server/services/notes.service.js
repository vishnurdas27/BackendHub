const { withUser } = require('../lib/db');

async function getNote(userId, slug) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      'select body, updated_at from public.topic_notes where user_id = $1 and slug = $2',
      [userId, slug],
    );
    return rows[0] ? { body: rows[0].body, updatedAt: rows[0].updated_at } : { body: '', updatedAt: null };
  });
}

// Saves the note; an empty note removes the row instead of keeping a blank one.
async function saveNote(userId, slug, body) {
  return withUser(userId, async (db) => {
    if (!body.trim()) {
      await db.query('delete from public.topic_notes where user_id = $1 and slug = $2', [userId, slug]);
      return { body: '', updatedAt: null };
    }
    const { rows } = await db.query(
      `insert into public.topic_notes (user_id, slug, body) values ($1, $2, $3)
       on conflict (user_id, slug) do update set body = excluded.body, updated_at = now()
       returning body, updated_at`,
      [userId, slug, body],
    );
    return { body: rows[0].body, updatedAt: rows[0].updated_at };
  });
}

module.exports = { getNote, saveNote };
