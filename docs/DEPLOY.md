# Deploying Backend Hub

The app is two parts: the API (`server/`, Node) and the site (`client/`,
static files after a build). The database and sign-in are already hosted by
Supabase. Both parts run on [Render](https://render.com)'s free plan, set up
by [`render.yaml`](../render.yaml) at the top of the repository.

**What the free plan means:** the site never sleeps. The API sleeps after 15
minutes with no requests, and the next visitor waits up to a minute while it
starts; the site says "Starting the server" meanwhile instead of looking
stuck. Render's paid Starter plan (about $7 a month) keeps the API awake:
change `plan: free` to `plan: starter` in `render.yaml`, or change it on the
service's page.

## 1. Database

The production API uses the Supabase project you already have. From your
machine, with `server/.env` pointing at it:

```powershell
cd server; npm run db:migrate
```

Run it again after every pull that adds a file to `server/db/migrations/`; it
only applies the new ones. (Render doesn't run migrations.)

## 2. Put the code on GitHub

Render deploys from a branch of the GitHub repository, and redeploys each
time that branch gets new commits. Push the branch you want live (usually
`main`) with `render.yaml` in it.

## 3. Create the services on Render

1. Sign up at <https://render.com> with your GitHub account, and let Render
   see the BackendHub repository.
2. **New** → **Blueprint** → choose the repository and the branch. Render
   reads `render.yaml` and lists two services: **backendhub-api** (the API,
   in Frankfurt, next to the database) and **backendhub** (the site).
3. Fill in the values it asks for. Copy each from your local `.env` files,
   except the two addresses:

   | Service | Variable | Value |
   |---|---|---|
   | backendhub-api | `CLIENT_URL` | `https://backendhub.onrender.com` |
   | backendhub-api | `DATABASE_URL` | from `server/.env` |
   | backendhub-api | `SUPABASE_URL` | from `server/.env` |
   | backendhub-api | `ADMIN_EMAILS` | from `server/.env` |
   | backendhub | `VITE_API_URL` | `https://backendhub-api.onrender.com/api` |
   | backendhub | `VITE_SUPABASE_URL` | from `client/.env` |
   | backendhub | `VITE_SUPABASE_PUBLISHABLE_KEY` | from `client/.env` |
   | backendhub | `VITE_GOOGLE_CLIENT_ID` | from `client/.env` |

4. **Apply**. The first deploy takes a few minutes.
5. Check each service's address at the top of its page. If a name was
   already taken, Render adds a few letters (for example
   `backendhub-x7k2.onrender.com`). Then fix the two addresses: on
   **backendhub-api** → Environment, set `CLIENT_URL` to the site's real
   address; on **backendhub** → Environment, set `VITE_API_URL` to the API's
   real address plus `/api`. Save each; the site must build again to pick up
   its new value (Manual Deploy → Deploy latest commit, if it doesn't start
   by itself).

Never put these values in `render.yaml` or anywhere else in the repository.

## 4. Sign-in for the new address

Use the site's address from step 3 (here `https://backendhub.onrender.com`):

- **Supabase** → Authentication → URL Configuration: set *Site URL* to the
  site's address, and add `https://backendhub.onrender.com/auth/callback` to
  *Redirect URLs* (keep the localhost ones for development).
- **Google Cloud** → Google Auth Platform → Clients → your web client: add
  `https://backendhub.onrender.com` to *Authorized JavaScript origins* (keep
  the localhost ones). *Authorized redirect URIs* stays the Supabase
  callback. Changes can take a few minutes.
- **Google Cloud** → Audience: while the app is in *Testing*, only test users
  can sign in. Choose *Publish app* when others should. The app asks only for
  name, email and picture, so Google doesn't need to review it.

## 5. Check it

1. `https://backendhub-api.onrender.com/api/health` shows
   `"db": "connected"` (the first visit may take a minute while it wakes).
2. The site opens, and a page deep in it (say `/topics/rest`) loads when you
   reload it.
3. Sign in with Google, mark a topic studied, reload: it's still marked.
4. Open `/lab/first-routes`, load the solution, run the tests: 6 of 6 pass.
5. Open `/admin` with the account in `ADMIN_EMAILS`.

## Good to know

- **Free plan limits.** A free web service gets 750 hours a month, enough for
  one service running all month. Supabase's free plan pauses a project after
  a week with no activity; restore it from the Supabase dashboard if that
  happens.
- **Updates.** Each push to the deployed branch redeploys both services. A
  new migration still has to be applied from your machine (step 1).
- **Another host.** Nothing here is Render-only. The API needs Node.js 22.12
  or newer (`npm ci`, then `npm start`, health check `GET /api/health`) and
  the variables above plus `NODE_ENV=production`. The site is the static
  files in `client/dist` after `npm ci && npm run build`, with every path
  serving `index.html`. The API Lab's PostgreSQL is about 16 MB of `.wasm`
  and `.data` files in `dist/assets`, fetched only when someone opens an
  exercise.
