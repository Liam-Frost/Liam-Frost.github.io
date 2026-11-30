# Liam Frost · Personal Site

English · [简体中文](README.zh-CN.md)

A personal website for photography, software projects, and a collection of films, books, games, and music. Built as a TypeScript monorepo with a public site, a separate admin app, and a Fastify API.

[![CI](https://github.com/Liam-Frost/Liam-Frost.github.io/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Liam-Frost/Liam-Frost.github.io/actions/workflows/ci.yml)
[![Docker smoke test](https://github.com/Liam-Frost/Liam-Frost.github.io/actions/workflows/docker.yml/badge.svg?branch=dev)](https://github.com/Liam-Frost/Liam-Frost.github.io/actions/workflows/docker.yml)
[![CodeQL enabled](https://img.shields.io/badge/CodeQL-enabled-2088FF?logo=github)](https://github.com/Liam-Frost/Liam-Frost.github.io/security/code-scanning)
[![Node.js 26.13+](https://img.shields.io/badge/Node.js-%E2%89%A526.13-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Code license: MIT](https://img.shields.io/badge/code_license-MIT-blue)](LICENSE)

**[Visit the website](https://www.twilightfrost.com)** · [Documentation](docs/README.md) · [Report a bug](https://github.com/Liam-Frost/Liam-Frost.github.io/issues) · [Report a vulnerability](SECURITY.md)

## Features

- **Photography portfolio** — responsive galleries, fullscreen viewing, image metadata, and adaptive image quality.
- **Project showcase** — technology filters, localized project details, Markdown descriptions, and image galleries.
- **Media collection** — films, series, anime, books, comics, games, music, and people, with ratings, reviews, progress, relationships, and a yearly review. MusicBrainz artist imports support people and groups; confirmed provider IDs link existing music while names remain suggestions.
- **Music and game integrations** — Spotify account imports and playlist management, a music player, and Steam library synchronization.
- **Separate admin app** — manage photos, projects, collections, uploads, and bulk actions without adding admin code to the public bundle.
- **Multilingual interface** — English, Simplified Chinese, Traditional Chinese, Japanese, and French on the public site, with light and dark themes.
- **Configurable homepage** — manage weighted manifestos, gear, technology categories and contact details; hide empty sections and control each section's visibility.
- **Collection management** — title, date, year and rating sorting, a dedicated featured-order page, and shared genre translations that preserve custom labels.
- **Unified website settings** — public identity/avatar, footer, theme/language defaults, localized privacy, tag dictionary and homepage switches; independent public/admin logos, gallery sign-in backgrounds and a generated site favicon. Integrations, analytics and audit remain separate settings pages.
- **Visitor analytics and audit history** — content views, player requests, traffic sources, missing-page paths and a read-only administrative audit trail. Administrator visits and browser privacy preferences are respected.
- **Adaptive loading and motion** — independent animation, filter, image and prefetch budgets, shimmer placeholders, reduced-motion support and section-aware reload restoration.
- **Styled error pages** — an integrated 404 with home and portfolio links, while API errors retain structured responses.

## Preview

Public homepage:

![Public homepage with the site's editorial typography and photography identity](docs/images/home-preview-en.png)

Admin overview, shown with demonstration data:

![Admin overview with quick actions, traffic cards and collection management navigation](docs/images/admin-preview-en.png)

### Project status

The public website and preview are available at the links above and **[preview.twilightfrost.com](https://preview.twilightfrost.com)**. Hosting details, infrastructure configuration, credentials, diagnostics, and operational instructions are maintained privately outside this repository.

This is a personal project under active development.

See [admin features](docs/admin.md), [collection UX and artist-source plans](docs/admin.md#collection-sorting-and-music-identities), [authentication protections and limits](docs/admin.md#authentication-limits), and [performance behavior](docs/performance.md). The current source includes MusicBrainz artist imports, editable person/group identities, confirmed-ID music matching, and explicit name-match suggestions. The unified website-settings design is documented in [the settings document](docs/admin.md#settings-layout-and-drafts); account and route changes remain proposals. Features reach production through the normal release process.

## Technology

| Area               | Stack                                            |
| ------------------ | ------------------------------------------------ |
| Public site        | React, React Router, Vite, TypeScript            |
| Admin              | React, Tailwind CSS, TanStack Query              |
| API                | Fastify, Zod, Node.js                            |
| Data               | PostgreSQL 16, Prisma                            |
| Images             | sharp, EXIF extraction, local upload storage     |
| Full-stack runtime | Docker Compose, Caddy, one application image     |
| Quality            | Vitest, ESLint, Prettier, GitHub Actions, CodeQL |

The full-stack runtime uses one origin: Caddy forwards requests to Fastify, which serves the public build, the admin build, API routes, and uploads. During development, Vite serves each frontend and proxies API requests.

## Quick start

### Requirements

- **Node.js 26.13+** and npm. CI and Docker run on Node 26; `.node-version` records the minimum LTS version.
- **PostgreSQL** for the full application. Docker Compose can provide a local PostgreSQL 16 instance.
- **Docker with Compose v2** only if using the container workflow or integration tests.

### 1. Install dependencies

```sh
git clone https://github.com/Liam-Frost/Liam-Frost.github.io.git
cd Liam-Frost.github.io
npm ci
```

To preview only the public frontend with bundled photo content:

```sh
npm run dev:web
```

Open <http://localhost:5173>. Continue below for the API, database-backed content, and admin app.

### 2. Configure the API and database

Copy the example environment file:

```sh
cp apps/api/.env.example apps/api/.env
```

Set `DATABASE_URL` in `apps/api/.env` to your local PostgreSQL connection. To use the development database from this repository:

```sh
docker compose up -d postgres
```

With the default Compose password and port, the example `DATABASE_URL` already matches that database. If you change the root Compose settings, update the API connection string to match.

Generate an admin password hash and a session secret:

```sh
npm run auth:hash -- "replace-with-your-own-password"
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Put the outputs in `ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET` respectively. You can also change `ADMIN_USERNAME` and `ADMIN_PATH`. Both values must be configured to enable admin login.

Optional provider keys enable the corresponding collection sources and account integrations. See the comments in [apps/api/.env.example](apps/api/.env.example) and the [admin guide](docs/admin.md). Basic local development does not require provider credentials.

### 3. Initialize and run

```sh
npm run db:init
npm run dev
```

Run `db:init` with a new dedicated database. The site starts empty. Sign in to the admin to set your identity, upload branding and photos, and add content. For an existing database use `db:deploy`. The collection and analytics demos are optional commands listed below.

| Service     | Default address                    |
| ----------- | ---------------------------------- |
| Public site | <http://localhost:5173>            |
| Admin       | <http://localhost:5174/admin>      |
| API health  | <http://localhost:8787/api/health> |

The admin address follows `ADMIN_PATH`. Development reads `apps/api/.env`; Docker Compose reads the root `.env`. See [local development](docs/local-development.md) for database and proxy setup and [deployment configuration](docs/deployment.md) for opt-in hosting.

## Run the complete stack with Docker

Docker runs PostgreSQL, the application image, and Caddy. It serves the public site and admin on the same origin.

```sh
cp .env.example .env
docker compose build
docker compose run --rm --no-deps --entrypoint node app apps/api/dist/hash-password.js "replace-with-your-own-password"
```

Set the printed hash as `ADMIN_PASSWORD_HASH` in the root `.env`, and set a random `ADMIN_SESSION_SECRET` of at least 32 characters. Then start the stack:

```sh
docker compose up -d --wait
```

Open <http://localhost:8080> and <http://localhost:8080/admin>, or the configured admin path. The application initializes a new database as an empty site and applies pending migrations to an existing one at startup. Database records and uploads persist in Docker volumes.

This is a **local verification setup**. Production credentials, HTTPS, off-server backups, monitoring, and a tested rollback procedure must be configured before a public VPS deployment. See [full local run](docs/local-development.md#full-local-run-docker-compose).

## Development commands

| Command                                                     | Purpose                                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------- |
| `npm run dev`                                               | Start the API and both Vite apps                                  |
| `npm run dev:web` / `npm run dev:admin` / `npm run dev:api` | Start an individual app                                           |
| `npm run build`                                             | Build the public site, admin, and API                             |
| `npm run typecheck`                                         | Check workspace TypeScript types                                  |
| `npm test`                                                  | Run API and integration-style route tests with Vitest             |
| `npm run lint`                                              | Check JavaScript, TypeScript, and React Hooks rules               |
| `npm run format:check`                                      | Verify formatting                                                 |
| `npm run format`                                            | Apply Prettier formatting                                         |
| `npm run db:migrate`                                        | Create and apply development migrations                           |
| `npm run db:init`                                           | Initialize a new empty site database                              |
| `npm run db:deploy`                                         | Apply committed migrations                                        |
| `npm run db:seed:collection`                                | Add a sample collection (entries, songs, playlist, people, links) |
| `npm run db:seed:analytics-demo`                            | Fill a database named `*demo*` with 60 days of sample statistics  |
| `npm run db:studio`                                         | Open Prisma Studio                                                |
| `bash docker/smoke-test.sh`                                 | Build and exercise the full container stack with disposable data  |

## Repository layout

```text
apps/
  web/             Public React site
  admin/           Separate admin application
  api/             Fastify service, Prisma schema, migrations, and tests
packages/
  content/         Photo content types and localization helpers
  shared/          API types, shared constants, and path rules
docker/            Caddy configuration, entrypoint, and smoke tests
docs/              Setup guides, architecture, decisions, and progress
scripts/           Maintenance helpers
.github/           CI workflows and Dependabot configuration
```

## Contributing and quality checks

Open an issue for a bug or proposed change, then submit a focused pull request. For personal reuse, update the site identity, content, and provider configuration rather than publishing the original personal content unchanged.

Before submitting a change, run:

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

PRs targeting `main` require the **Quality checks** and **smoke** checks to pass. CI covers formatting, lint, types, tests, and the full build; the Docker check exercises the production image, authentication, uploads, migrations, and persistence. The Docker badge above tracks `dev`, where that workflow runs on every push. The CodeQL badge links to the repository's scan results.

[Repository maintenance](docs/local-development.md#repository-checks) documents branch rules, dependency updates, security findings, and outstanding setup tasks.

## Documentation

- [Local development and Docker](docs/local-development.md)
- [Admin setup and integrations](docs/admin.md)
- [Database and migrations](docs/local-development.md#database-and-migrations)
- [Architecture](docs/architecture.md)
- [Repository maintenance](docs/local-development.md#repository-checks)
- [Project documentation index](docs/README.md)

## Security

Report vulnerabilities privately through [GitHub's vulnerability reporting form](https://github.com/Liam-Frost/Liam-Frost.github.io/security/advisories/new), following [SECURITY.md](SECURITY.md). Keep credentials, session cookies, and personal data out of public issues and logs.

## License and attribution

Original software source code and technical documentation are available under the **[MIT License](LICENSE)**. Preserve the copyright and license notice when copying or redistributing the software or substantial portions of it. Visible website attribution is optional; a link to this repository is appreciated.

The tab bar, glass surfaces and admin slider in `apps/web/src/vendor/cupertinocn` are adapted from [CupertinoCN](https://github.com/vantezzen/cupertinocn). That project declares no license, so that folder is not covered by this repository's MIT License.

**Photographs, personal writing, portraits, branding, and third-party materials are excluded from the software license.** See [content and third-party rights](CONTENT-LICENSE.md), including the rules for content embedded in seed data or referenced by URL.
