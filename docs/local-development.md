# Local Development and Full Local Run

There are two ways to run the site locally:

|           | `npm run dev`                                                                                  | Docker Compose                                     |
| --------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| For       | Day-to-day development                                                                         | Checking the production setup before deploying     |
| Runs      | Vite dev servers (hot reload) + API via `tsx watch`                                            | One production image behind Caddy, plus PostgreSQL |
| Addresses | Site `http://localhost:5173`, admin `http://localhost:5174/admin`, API `http://localhost:8787` | Everything at `http://localhost:8080`              |
| Settings  | `apps/api/.env`                                                                                | `.env` next to `compose.yaml`                      |

## Development (`npm run dev`)

Requirements: Node.js 26.13 or newer, and a PostgreSQL database for photos, projects and music settings (the site works without one, with no managed content). CI and Docker use Node 26; `.node-version` records the minimum LTS version.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `apps/api/.env` from `apps/api/.env.example` and set:
   - `DATABASE_URL`. Without Docker, `npx prisma dev` (run in `apps/api`, keep the window open) starts a local PostgreSQL and prints a URL; replace the database name `template1` in it with `postgres`. For a new Docker database, first copy the root `.env.example` to `.env`. Then `docker compose up -d postgres` gives you `postgresql://personal_home:personal_home_dev@localhost:5432/personal_home?schema=public`. Keep the existing connection settings when working with an established database.
   - `ADMIN_PASSWORD_HASH` (`npm run auth:hash -- your-password`) and `ADMIN_SESSION_SECRET` (32+ characters).

3. Initialize the schema in a new, dedicated database using its owning role:

   ```bash
   npm run db:init
   ```

   For a sample collection that shows every feature (can be run again; sources without credentials are skipped):

   - films, series, anime, books, comics and games (TMDB, Bangumi, Open Library, AniList, IGDB) with ratings, reviews, progress and finished dates in 2025 and 2026 (回顾 can switch years); one hidden entry;
   - six songs from iTunes (two on one album for the album view, all in the player) in the playlist 动画歌曲;
   - people (Hayao Miyazaki and Bong Joon-ho from TMDB, others by name) credited on their works, songs linked as openings / endings / insert songs, anime linked to the manga they adapt, two related films;
   - games with Steam-style playtime, last played and purchase dates.

   Films, series and TMDB people need `TMDB_API_KEY`; games need `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`. Set `UPLOAD_DIR` to keep its images out of `apps/api/uploads`.

   ```bash
   npm run db:seed:collection
   ```

4. Start everything:

   ```bash
   npm run dev
   ```

Notes:

- `prisma dev` may take port 8787 for its own service. If the API reports the port is in use, set another `PORT` in `apps/api/.env` together with `ADMIN_API_PROXY` / `WEB_API_PROXY` (e.g. `http://127.0.0.1:8788`) so the dev servers follow.
- If TMDB, Bangumi or Spotify need a proxy on your network, set `HTTPS_PROXY` (e.g. `http://127.0.0.1:10808`) in `apps/api/.env`. Node does not use the Windows system proxy, so without this the admin's collection search reports "无法连接 TMDB / Bangumi".
- `npm run db:backfill:romaji` adds AniList romaji titles (English and French) to anime added before this feature.

Run `npm run db:init` for first installation and `npm run db:deploy` for existing databases. Running raw Prisma migrations on a new database replays historical stack examples. The initializer removes only those records in a schema it has marked as a fresh installation. If initialization is interrupted, rerun the same command before starting the app. Existing schemas are preserved.

## Full Local Run (Docker Compose)

Requirements: Docker Desktop (Windows: with the WSL 2 backend) or Docker Engine with Compose v2.

1. For a new installation, create `.env` next to `compose.yaml` from `.env.example`. With an existing installation, keep its `.env` and [deployment identifiers](deployment.md#existing-local-deployments).

2. Build the image and create the admin password hash:

   ```bash
   docker compose build
   docker compose run --rm --no-deps --entrypoint node app apps/api/dist/hash-password.js "your-password"
   ```

   Put the printed hash into `ADMIN_PASSWORD_HASH`, and a random string of 32+ characters into `ADMIN_SESSION_SECRET`.

3. Start the stack:

   ```bash
   docker compose up -d --wait
   ```

   The app initializes a new database as an empty site and applies pending migrations to existing databases.

4. Open `http://localhost:8080` (site) and `http://localhost:8080/admin` (admin, or your `ADMIN_PATH`).

What runs:

- **postgres**: PostgreSQL 16; data in the `postgres_data` volume; also published on `127.0.0.1:5432` for database tools and `npm run dev`.
- **app**: the production image (`Dockerfile`). Fastify serves the API, the site (`apps/web/dist`), the admin (`apps/admin/dist`) and `/uploads`. Uploaded images live in the `uploads` volume. It runs as a non-root user and has a health check on `/api/health`.
- **caddy**: the only published entry point (`HTTP_PORT`, default 8080). With `SITE_ADDRESS` set to a domain it serves HTTPS with automatic certificates.

Common commands:

```bash
docker compose logs -f app        # follow the app log
docker compose up -d --build      # rebuild and restart after code changes
docker compose down               # stop (data is kept in the volumes)
docker compose down -v            # stop and DELETE all data (database, uploads, certificates)
```

If `docker compose up` reports that port 5432 or 8080 is already allocated, change `POSTGRES_PORT` or `HTTP_PORT` in `.env`.

`ADMIN_COOKIE_SECURE` defaults to `true` in Docker; `.env.example` sets `false` so the admin works over plain HTTP locally. Set it back to `true` once the site is served over HTTPS.

Data survives `docker compose down` / `up` and restarts. Back up the `postgres_data` and `uploads` volumes together.

## Checking the Docker Setup

`docker/smoke-test.sh` builds the image and runs the whole stack under a separate compose project (ports 18080/15432, its own volumes): site, admin page, empty-database initialization, admin login, photo upload and project creation with an uploaded cover, the music endpoint, then a restart to check that data and migrations survive. It removes its containers and volumes afterwards.

```bash
bash docker/smoke-test.sh
```

GitHub Actions runs it on every push to `dev` and every pull request to `main` (`.github/workflows/docker.yml`), so the Docker setup is checked even on machines without Docker.

## Production Build Without Docker

```bash
npm run build                       # site, admin, and the API bundle (apps/api/dist)
cd apps/api
npx prisma migrate deploy
NODE_ENV=production node dist/server.js
```

The bundle includes the workspace packages and the generated Prisma client; the npm dependencies of `apps/api` must be installed.

## Database and migrations

Use the connection string in [apps/api/.env.example](../apps/api/.env.example) for local PostgreSQL. Prisma configuration lives in apps/api/prisma.config.ts. The client is generated to apps/api/src/generated/prisma. Build and type checks generate the client on a fresh checkout. Install the trusted CA when connecting to a database with a certificate issued by a private authority.

| Command             | Use                                                           |
| ------------------- | ------------------------------------------------------------- |
| npm run db:generate | Regenerate the Prisma client                                  |
| npm run db:migrate  | Develop and apply migrations locally, regenerate              |
| npm run db:deploy   | Apply committed migrations                                    |
| npm run db:push     | Prototype schema changes on a disposable development database |
| npm run db:init     | Initialize a new empty site database                          |
| npm run db:studio   | Inspect the database                                          |

See the [schema](../apps/api/prisma/schema.prisma) and [migration files](../apps/api/prisma/migrations/) for data models and migration history. A development database created by schema push has no migration history and may need to be recreated or baselined. The container applies pending migrations unless MIGRATE_ON_START is disabled. Use the existing release process for production.

## Repository checks

Run npm ci, npm run lint, npm run format:check, npm run typecheck, npm test and npm run build. The [CI](../.github/workflows/ci.yml) and [Docker](../.github/workflows/docker.yml) workflows define current triggers, test jobs and reported check names. Check the branch's required status checks before merging.

[Dependabot configuration](../.github/dependabot.yml) defines dependency groups and schedules. For compiler and lint tool upgrades, verify compatibility across workspaces and run the regular checks. Report vulnerabilities through the private process in [SECURITY.md](../SECURITY.md).
