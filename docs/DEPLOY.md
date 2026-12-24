# Deploying Backend Hub

The app is two parts: the API (`server/`, Node) and the site (`client/`,
static files after a build). The database and sign-in are already hosted by
Supabase. Any host works; this is the checklist, whichever you pick.

You'll need the site's address before you start (for example
`https://backendhub.example.com`), and the API's (for example
`https://api.backendhub.example.com`, or the address the host gives you).

## 1. Database

The production API can use the Supabase project you already have. From your
machine, with `server/.env` pointing at it:

```powershell
cd server; npm run db:migrate
```

Run it again after every pull that adds a file to `server/db/migrations/`; it
only applies the new ones.

## 2. The API (`server/`)

Any host that runs Node.js 22.12 or newer.

- Root directory: `server`
- Install: `npm ci`
- Start: `npm start` (runs `node index.js`)
- Health check: `GET /api/health` (200 when the database answers)

Environment variables (the same names as `server/.env`; set them in the
host's dashboard, never in the repository):

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (also makes Express trust the host's proxy for rate limiting) |
| `PORT` | Usually set by the host; otherwise `5000` |
| `CLIENT_URL` | The site's address, no trailing slash. Comma-separate several (for example the site and a preview address) |
| `DATABASE_URL` | The Supabase connection string that works for you locally. If the host has no IPv6, use Supabase's *Session pooler* string (Connect → Session pooler) |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `ADMIN_EMAILS` | Your Google account's email, for `/admin` |

## 3. The site (`client/`)

Any static host.

- Root directory: `client`
- Build: `npm ci && npm run build`
- Publish: `client/dist`
- Every path must serve `index.html` (the app does its own routing, so
  opening `/lab/todo-api` directly has to work). Netlify: a `_redirects` file
  with `/* /index.html 200`. Vercel: a rewrite of `/(.*)` to `/index.html`.
  Cloudflare Pages does this by default.

Build-time variables (baked into the files, all public):

| Variable | Value |
|---|---|
| `VITE_API_URL` | The API's address plus `/api` |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The publishable key (never the secret or service_role key) |
| `VITE_GOOGLE_CLIENT_ID` | The Google OAuth client ID |

The API Lab's PostgreSQL is about 16 MB of `.wasm` and `.data` files in
`dist/assets`, fetched only when someone opens an exercise. Hosts serve
`.wasm` with the right type already; check it if the lab says WebAssembly
failed to load.

## 4. Sign-in for the new address

- **Supabase** → Authentication → URL Configuration: set *Site URL* to the
  site's address, and add `https://<site>/auth/callback` to *Redirect URLs*
  (keep the localhost ones for development).
- **Google Cloud** → Google Auth Platform → Clients → your web client: add
  the site's address to *Authorized JavaScript origins* (Google's sign-in
  button needs it). The redirect URI stays the Supabase one.
- **Google Cloud** → Audience: while the app is in *Testing*, only test users
  can sign in. Choose *Publish app* when others should. The app asks only for
  name, email and picture, so Google doesn't need to review it.

## 5. Check it

1. `https://<api>/api/health` shows `"db": "connected"`.
2. The site opens, and a page deep in it (say `/topics/rest`) loads when you
   reload it.
3. Sign in with Google, mark a topic studied, reload: it's still marked.
4. Open `/lab/first-routes`, load the solution, run the tests: 6 of 6 pass.
5. Open `/admin` with the account in `ADMIN_EMAILS`.
