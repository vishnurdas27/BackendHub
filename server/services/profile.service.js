const { withUser } = require('../lib/db');

function toProfile(row) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    lastSlug: row.last_slug,
    createdAt: row.created_at,
  };
}

// The signed-in person's profile. The database trigger makes it when the
// account is created; if the account is older than the migration, it is made
// here from what the sign-in token says.
async function getMe(user) {
  return withUser(user.id, async (db) => {
    const { rows } = await db.query(
      `insert into public.profiles (id, email, display_name, avatar_url)
       values ($1, $2, $3, $4)
       on conflict (id) do update set id = excluded.id
       returning id, email, display_name, avatar_url, last_slug, created_at`,
      [user.id, user.email, user.name, user.avatarUrl],
    );
    return toProfile(rows[0]);
  });
}

module.exports = { getMe };
