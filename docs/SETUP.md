# Setting up Supabase and Google sign-in

Backend Hub needs one Supabase project (the database, and sign-in) and one
Google OAuth client (so people can sign in with Google). This guide sets both
up for local development. It takes about 20 minutes.

Never paste keys or passwords into chat, issues or commits. They go only in
the two `.env` files, which git ignores.

## What goes where

| Value | Where you find it | Goes in |
|---|---|---|
| Project URL | Supabase → Project Settings → Data API | `server/.env` `SUPABASE_URL` and `client/.env` `VITE_SUPABASE_URL` |
| Publishable key | Supabase → Project Settings → API Keys | `client/.env` `VITE_SUPABASE_PUBLISHABLE_KEY` |
| Database connection string | Supabase → **Connect** → Session pooler | `server/.env` `DATABASE_URL` |
| Google Client ID and secret | Google Cloud → Google Auth Platform → Clients | Supabase only (Authentication → Providers → Google) |

The publishable key is safe in the browser: it only lets people sign in. The
database password and Supabase's **secret** / `service_role` keys must never
go in `client/.env`; this app doesn't need the secret keys at all.

## 1. Create the Supabase project

1. Sign in at <https://supabase.com/dashboard> and choose **New project**.
2. Name it (for example `backend-hub`), set a strong **database password**
   and save it in your password manager, and pick the region nearest your
   learners (for India: **Mumbai, `ap-south-1`**).
3. Wait for the project to finish setting up.

## 2. Create the Google OAuth client

1. Open <https://console.cloud.google.com/>, and create a project (or pick one).
2. Go to **Google Auth Platform**.
   - **Branding**: app name `Backend Hub`, your support email, and your
     developer contact email.
   - **Audience**: choose **External**. While the app is in *Testing*, only
     the Google accounts you add under **Test users** can sign in; add your
     own. Publish the app later when others should be able to sign in.
   - **Data access**: the default scopes (`openid`, `email`, `profile`) are
     all this app uses.
3. Go to **Clients** → **Create client** → type **Web application**.
   - **Authorized JavaScript origins**: `http://localhost:5173` and
     `http://localhost` (Google's sign-in button needs both when testing
     on your own computer).
   - **Authorized redirect URIs**: `https://<project-ref>.supabase.co/auth/v1/callback`
     (Supabase shows this exact address on its Google provider page, step 3.)
4. Create it and copy the **Client ID** and **Client secret**.

### Why the site uses Google's own button

The sign-in page shows Google's **Continue with Google** button (Google
Identity Services). Google gives the sign-in straight to this site, which
passes it to Supabase. Google's sign-in screen and its "… received this
profile info" email then name this site. With Supabase's redirect flow they
would name `<project-ref>.supabase.co`, because that is where Google would
send the sign-in. Leave `VITE_GOOGLE_CLIENT_ID` empty to use the redirect
flow instead.

To show the name **Backend Hub** and your logo instead of the site's
address, Google has to verify the app's branding: Google Auth Platform →
**Branding** → verify. That needs your own domain with a home page and a
privacy policy, so do it once the site is deployed.

## 3. Turn on Google in Supabase

1. Supabase → **Authentication** → **Sign In / Providers** → **Google**.
2. Turn it on, paste the Client ID and Client secret, and save.
3. Supabase → **Authentication** → **URL Configuration**:
   - **Site URL**: `http://localhost:5173`
   - **Redirect URLs**: add `http://localhost:5173/auth/callback`

When you deploy, add the live site's address in the same three places: the
Google client's JavaScript origins, the Supabase Site URL, and the Supabase
Redirect URLs (`https://your-site/auth/callback`). The redirect settings are
used only by the fallback redirect flow and by sign-in links that come back
to `/auth/callback`.

## 4. Fill in the `.env` files

```powershell
Copy-Item server\.env.example server\.env
```

```powershell
Copy-Item client\.env.example client\.env
```

Then edit them:

- `server/.env`
  - `DATABASE_URL`: Supabase → **Connect** → **Session pooler** connection
    string, with your database password in place of `[YOUR-PASSWORD]`. (The
    direct connection needs IPv6, which many home networks lack.)
  - `SUPABASE_URL`: the Project URL, `https://<project-ref>.supabase.co`.
  - `ADMIN_EMAILS`: your Google account's email, so you can open the site
    usage page at `/admin`. Several admins: separate them with commas.
- `client/.env`
  - `VITE_SUPABASE_URL`: the same Project URL.
  - `VITE_SUPABASE_PUBLISHABLE_KEY`: the publishable key (`sb_publishable_…`).
    Older projects can use the legacy **anon** key instead.
  - `VITE_GOOGLE_CLIENT_ID`: the Google client's **Client ID** from step 2
    (`….apps.googleusercontent.com`), the same one you pasted into Supabase.
    It's public: Google shows it in every sign-in link.

## 5. Create the tables

```powershell
cd server; npm install; npm run db:migrate
```

This runs `server/db/migrations/*.sql` in order and records each one, so
running it again does nothing (and running it after pulling new code applies
only the new ones). It creates the tables for profiles, topic progress, study
days, notes, flashcard reviews, site usage, interview answers, test scores,
project steps and the API Lab, turns on row-level security for each, and
adds the trigger that creates a profile when someone signs in for the first
time.

## 6. Run the app

```powershell
cd server; npm run dev
```

```powershell
cd client; npm install; npm run dev
```

Open <http://localhost:5173>, choose **Sign in**, and sign in with a Google
account you added as a test user. Mark a topic studied, sign out and back in:
it should still be marked. Supabase → **Authentication** → **Users** now lists
you, and the Table Editor shows your row in `profiles`.

## If something goes wrong

| What you see | Likely cause |
|---|---|
| Google says `redirect_uri_mismatch` | The redirect URI in the Google client must be exactly `https://<project-ref>.supabase.co/auth/v1/callback`. |
| The sign-in page shows no Google button, and the console says the origin is not allowed | Add `http://localhost:5173` and `http://localhost` to the Google client's Authorized JavaScript origins (step 2). Changes can take a few minutes. |
| "Unacceptable audience in id_token" or "Passed nonce and nonce in id_token should either both exist or not" | `VITE_GOOGLE_CLIENT_ID` must be the same client ID that's in Supabase's Google provider. |
| Google says the app is blocked or you can't sign in | The app is in *Testing* and your account isn't a test user. Add it under Audience → Test users. |
| Back on the site: "Sign-in didn't finish", "provider is not enabled" | Google isn't turned on in Supabase (step 3), or the change wasn't saved. |
| Signed in, then a red bar: "The server could not verify your sign-in" | `SUPABASE_URL` in `server/.env` is a different project from `VITE_SUPABASE_URL`, or the project still signs tokens with the legacy shared secret: set `SUPABASE_JWT_SECRET` (Project Settings → JWT Keys → Legacy JWT secret). |
| "Can't reach the Backend Hub server" | The API isn't running, or `VITE_API_URL` points somewhere else. |
| The browser console shows a CORS error | `CLIENT_URL` in `server/.env` must be the site's exact origin, `http://localhost:5173`. |
| `npm run db:migrate` fails with a password error | Wrong password in `DATABASE_URL`, or special characters in it that need URL-encoding (for example `@` as `%40`). |
| The server exits with "Missing required environment variables" | `server/.env` is missing or incomplete; compare it with `server/.env.example`. |
