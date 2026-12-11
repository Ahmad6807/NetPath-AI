# NetPath AI

NetPath AI is an algorithm-visualization app: a React + Vite single-page frontend
backed by an Express 5 API, with users and saved graphs stored in PostgreSQL
through Drizzle ORM.

**Live demo:** https://netpath-ai.vercel.app

This repository is a pnpm workspace monorepo.

## Project layout

| Path | Purpose |
| --- | --- |
| `artifacts/netpath-ai` | React + Vite frontend (`@workspace/netpath-ai`) |
| `artifacts/api-server` | Express API server (`@workspace/api-server`) |
| `lib/db` | Drizzle schema and PostgreSQL pool (`@workspace/db`) |
| `lib/api-spec` | OpenAPI spec and Orval codegen config (`@workspace/api-spec`) |
| `lib/api-client-react` | Generated React Query hooks and fetch client (`@workspace/api-client-react`) |
| `lib/api-zod` | Generated Zod schemas (`@workspace/api-zod`) |
| `scripts` | Small workspace utility package (`@workspace/scripts`) |
| `attached_assets` | Original project requirements/design notes |

## Requirements

- Node.js 24 (Node 22+ should work)
- pnpm 10 (`npm install --global pnpm@10`, or `corepack enable pnpm`)
- PostgreSQL 14 or newer

## 1. Install dependencies

```bash
pnpm install
```

The repository uses `pnpm-lock.yaml`; keep it in sync rather than switching
package managers.

## 2. Configure environment variables

The apps read configuration from the process environment. `.env.example` lists
every supported variable; it is a reference template, not an automatically
loaded file. Export the variables in your shell (or use your own `.env` loader)
before starting the services.

Required for the API and database:

```bash
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/netpath_ai"
```

Strongly recommended outside local development:

```bash
export SESSION_SECRET="a-long-random-string"
```

Optional:

| Variable | Used by | Default | Meaning |
| --- | --- | --- | --- |
| `PORT` | API server / Vite | `8080` / `5173` | Port the running service listens on |
| `BASE_PATH` | Vite | `/` | Base URL path for the frontend build |
| `API_PROXY_TARGET` | Vite dev/preview server | `http://localhost:8080` | Where `/api` requests are proxied |
| `LOG_LEVEL` | API server | `info` | Pino log level |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | API server | — / `587` / — / — / `noreply@netpathai.com` | Welcome-email delivery; when unset, the server logs and skips the email |

## 3. Create the database schema

Create an empty PostgreSQL database, then push the Drizzle schema:

```bash
pnpm --filter @workspace/db run push
```

`drizzle-kit push` applies `lib/db/src/schema` directly; there is no migrations
folder. Use `pnpm --filter @workspace/db run push-force` only if you accept
destructive schema changes.

## 4. Run locally

Run the API and the web app in two terminals.

API server (builds the bundle, then starts it on `http://localhost:8080`):

```bash
pnpm --filter @workspace/api-server run dev
```

Frontend (Vite on `http://localhost:5173`, proxying `/api` to the API server):

```bash
pnpm --filter @workspace/netpath-ai run dev
```

Open http://localhost:5173.

Health check:

```bash
curl http://localhost:8080/api/healthz
```

## 5. Typecheck and build

```bash
pnpm run typecheck   # all workspace packages
pnpm run build       # typecheck + build every package
```

Build output:

- Frontend: `artifacts/netpath-ai/dist/public`
- API: `artifacts/api-server/dist/index.mjs`

Regenerate the API client and Zod schemas after editing
`lib/api-spec/openapi.yaml`:

```bash
pnpm --filter @workspace/api-spec run codegen
```

## Deployment notes

The frontend is a client-side-routed SPA that calls the API on the same origin
under `/api`. When hosting the built frontend, serve `dist/public` with a
rewrite of all unknown paths to `index.html`, and reverse-proxy `/api` to the
API server. Start the API with:

```bash
NODE_ENV=production PORT=8080 node --enable-source-maps artifacts/api-server/dist/index.mjs
```

Set `DATABASE_URL` and `SESSION_SECRET` in the deployment environment.
